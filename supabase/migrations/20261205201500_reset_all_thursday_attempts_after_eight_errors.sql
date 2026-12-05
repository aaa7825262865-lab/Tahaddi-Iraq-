CREATE OR REPLACE FUNCTION public.submit_answer_server(p_user_id uuid, p_attempt_id bigint, p_question_id bigint, p_delivery_id uuid, p_answer text, p_request_id text, p_section_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_attempt public.challenge_attempts%rowtype;
  v_question public.questions%rowtype;
  v_delivery public.question_deliveries%rowtype;
  v_correct boolean := false;
  v_timeout boolean := false;
  v_new_incorrect integer;
  v_new_total integer;
  v_new_status text;
  v_event_id bigint;
  v_elapsed integer;
  v_next_index integer;
  v_cfg public.challenge_definitions%rowtype;
  v_round_number integer;
  v_round_lost boolean := false;
  v_round_completed boolean := false;
  v_round_credit integer := 0;
  v_round_correct_count integer := 0;
  v_thursday_net integer := 0;
  v_balance integer := 0;
  v_thursday_balance integer := 0;
  v_today date;
begin
  if p_user_id is null or p_attempt_id is null or p_question_id is null or p_delivery_id is null
     or p_request_id is null or length(trim(p_request_id))<8 or length(trim(p_request_id))>120 then
    raise exception 'invalid_request' using errcode='22023';
  end if;

  if p_answer is not null and upper(trim(p_answer)) not in ('A','B','C','D') then
    raise exception 'invalid_answer' using errcode='22023';
  end if;

  select id,is_correct into v_event_id,v_correct
  from public.answer_events
  where user_id=p_user_id and request_id=trim(p_request_id);

  if found then
    return jsonb_build_object('ok',true,'duplicate',true,
      'event_id',v_event_id,'is_correct',v_correct);
  end if;

  select * into v_attempt
  from public.challenge_attempts
  where id=p_attempt_id and user_id=p_user_id
  for update;

  if not found then raise exception 'attempt_not_found' using errcode='P0002'; end if;
  if v_attempt.status<>'in_progress' then raise exception 'attempt_not_active' using errcode='55000'; end if;

  select * into v_delivery
  from public.question_deliveries
  where id=p_delivery_id and user_id=p_user_id
    and attempt_id=p_attempt_id and question_id=p_question_id
  for update;

  if not found then raise exception 'delivery_not_found' using errcode='P0002'; end if;
  if v_delivery.consumed_at is not null then raise exception 'delivery_already_used' using errcode='55000'; end if;

  v_timeout := clock_timestamp()>v_delivery.expires_at;
  if p_answer is null and not v_timeout then
    raise exception 'answer_required_before_expiry' using errcode='22023';
  end if;

  v_elapsed := greatest(0,least(2147483647,
    round(extract(epoch from (least(clock_timestamp(),v_delivery.expires_at)-v_delivery.issued_at))*1000)::bigint
  ))::integer;

  select * into v_question
  from public.questions
  where id=p_question_id and is_active=true;
  if not found then raise exception 'question_not_found' using errcode='P0002'; end if;

  if v_question.challenge_type is not null and v_question.challenge_type<>v_attempt.challenge_type then
    raise exception 'question_type_mismatch' using errcode='22023';
  end if;

  if not v_timeout then
    v_correct := upper(trim(p_answer))=upper(trim(v_question.correct_answer));
  end if;

  v_new_total := v_attempt.total_answers+1;
  v_new_incorrect := v_attempt.incorrect_count+case when v_correct then 0 else 1 end;
  v_new_status := v_attempt.status;
  v_next_index := v_attempt.current_question_index+1;
  v_today := v_attempt.challenge_date;

  if v_attempt.challenge_type='daily' then
    v_round_number := floor(v_attempt.current_question_index::numeric/25)::integer+1;
    if not v_correct then
      v_round_lost := true;
      -- One wrong answer forfeits this 25-question round only.
      v_next_index := v_round_number*25;
    elsif (v_attempt.current_question_index % 25)=24 then
      v_round_completed := true;
    end if;

    if v_next_index>=200 then
      v_new_status := 'completed';
    end if;

  elsif v_attempt.challenge_type='thursday' then
    select * into v_cfg
    from public.challenge_definitions
    where challenge_type='thursday';
    if not found then raise exception 'competition_not_ready' using errcode='55000'; end if;
    if v_new_incorrect>=v_cfg.max_wrong_answers then
      v_new_status := 'reset';
    end if;
  end if;

  insert into public.answer_events(
    user_id,question_id,answer,is_correct,is_timeout,attempt_id,
    challenge_type,section_key,response_time_ms,request_id,round_number
  )
  values(
    p_user_id,p_question_id,case when v_timeout then null else upper(trim(p_answer)) end,
    v_correct,v_timeout,p_attempt_id,v_attempt.challenge_type,p_section_key,
    v_elapsed,trim(p_request_id),
    case when v_attempt.challenge_type='daily' then v_round_number else null end
  )
  returning id into v_event_id;

  update public.question_deliveries
  set consumed_at=clock_timestamp()
  where id=p_delivery_id;

  -- Daily earnings are banked only when the entire 25-question round is completed.
  -- A failed round earns zero; previously completed rounds remain untouched.
  if v_attempt.challenge_type='daily' and v_round_completed then
    select count(*)::integer into v_round_correct_count
    from public.answer_events
    where attempt_id=p_attempt_id and user_id=p_user_id
      and round_number=v_round_number and is_correct=true;

    with inserted as (
      insert into public.wallet_transactions(
        user_id,wallet_type,amount,reason,reference_type,reference_id,idempotency_key,metadata
      )
      select ae.user_id,'question',200,'daily_correct_answer','answer_event',ae.id::text,
        'challenge-answer:'||ae.id::text,
        jsonb_build_object('challenge_type','daily','challenge_date',v_today,
          'attempt_id',p_attempt_id,'round_number',v_round_number)
      from public.answer_events ae
      where ae.attempt_id=p_attempt_id and ae.user_id=p_user_id
        and ae.round_number=v_round_number and ae.is_correct=true
      on conflict (idempotency_key) do nothing
      returning amount
    )
    select coalesce(sum(amount),0)::integer into v_round_credit from inserted;

    if v_round_credit>0 then
      update public.wallets
      set question_balance=question_balance+v_round_credit,updated_at=now()
      where user_id=p_user_id;
      if not found then raise exception 'wallet_not_found' using errcode='P0002'; end if;
    end if;
  end if;

  -- Thursday earnings are tracked separately so an 8-error reset cannot erase daily earnings.
  if v_attempt.challenge_type='thursday' and v_correct then
    insert into public.wallet_transactions(
      user_id,wallet_type,amount,reason,reference_type,reference_id,idempotency_key,metadata
    )
    values(
      p_user_id,'thursday_question',200,'thursday_correct_answer','answer_event',v_event_id::text,
      'challenge-answer:'||v_event_id::text,
      jsonb_build_object('challenge_type','thursday','challenge_date',v_today,'attempt_id',p_attempt_id)
    )
    on conflict (idempotency_key) do nothing;

    update public.wallets
    set thursday_question_balance=thursday_question_balance+200,updated_at=now()
    where user_id=p_user_id;
    if not found then raise exception 'wallet_not_found' using errcode='P0002'; end if;
  end if;

  if v_new_status='reset' and v_attempt.challenge_type='thursday' then
    select coalesce(sum(amount),0)::integer into v_thursday_net
    from public.wallet_transactions
    where user_id=p_user_id and wallet_type='thursday_question'
      and metadata->>'challenge_type'='thursday'
      and metadata->>'challenge_date'=v_today::text;

    if v_thursday_net>0 then
      insert into public.wallet_transactions(
        user_id,wallet_type,amount,reason,reference_type,reference_id,idempotency_key,metadata
      )
      values(
        p_user_id,'thursday_question',-v_thursday_net,'thursday_eight_wrong_reset',
        'thursday_competition',v_today::text,'thursday-reset:'||p_attempt_id::text,
        jsonb_build_object('challenge_type','thursday','challenge_date',v_today,'attempt_id',p_attempt_id)
      )
      on conflict (idempotency_key) do nothing;

      update public.wallets
      set thursday_question_balance=greatest(0,thursday_question_balance-v_thursday_net),updated_at=now()
      where user_id=p_user_id;
      if not found then raise exception 'wallet_not_found' using errcode='P0002'; end if;
    end if;
  end if;

  if v_new_status='reset' then
    -- Eight wrong answers erase the user's entire Thursday competition record for today,
    -- including any earlier completed attempt in this same Thursday competition.
    update public.challenge_attempts
    set current_question_index=0,correct_count=0,incorrect_count=0,total_answers=0,
      eligible=false,status='reset',section_key=null,completed_at=null,updated_at=now()
    where user_id=p_user_id and challenge_type='thursday'
      and challenge_date=v_today and status in ('in_progress','completed');

    update public.challenge_sessions
    set status='finished',ended_at=coalesce(ended_at,now())
    where user_id=p_user_id
      and attempt_id in (
        select id from public.challenge_attempts
        where user_id=p_user_id and challenge_type='thursday' and challenge_date=v_today
      )
      and status='active';

  else
    update public.challenge_attempts
    set current_question_index=v_next_index,
      correct_count=correct_count+case when v_correct then 1 else 0 end,
      incorrect_count=v_new_incorrect,
      total_answers=v_new_total,
      eligible=case
        when v_attempt.challenge_type='daily' and v_new_status='completed'
          then (v_attempt.correct_count+case when v_correct then 1 else 0 end)>=50
        when v_attempt.challenge_type='thursday'
          then (eligible or (v_attempt.correct_count+case when v_correct then 1 else 0 end)>=50)
        else eligible
      end,
      status=v_new_status,
      section_key=p_section_key,
      completed_at=case when v_new_status='completed' then now() else completed_at end,
      updated_at=now()
    where id=p_attempt_id;

    if v_new_status='completed' then
      update public.challenge_sessions
      set status='finished',ended_at=coalesce(ended_at,now())
      where attempt_id=p_attempt_id and user_id=p_user_id and status='active';
    end if;
  end if;

  select question_balance,thursday_question_balance
  into v_balance,v_thursday_balance
  from public.wallets where user_id=p_user_id;

  return jsonb_build_object(
    'ok',true,'duplicate',false,'event_id',v_event_id,
    'is_correct',v_correct,'is_timeout',v_timeout,'status',v_new_status,
    'round_lost',v_round_lost,'round_completed',v_round_completed,
    'round_number',v_round_number,'round_earned_amount',v_round_credit,
    'total_answers',case when v_new_status='reset' then 0 else v_new_total end,
    'incorrect_count',case when v_new_status='reset' then 0 else v_new_incorrect end,
    'next_question_index',case when v_new_status='reset' then 0 else v_next_index end,
    'question_balance',coalesce(v_balance,0),
    'thursday_question_balance',coalesce(v_thursday_balance,0),
    'response_time_ms',v_elapsed
  );
end;
$function$
