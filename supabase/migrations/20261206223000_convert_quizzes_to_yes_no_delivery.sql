alter table public.question_deliveries
  add column if not exists presented_question_text text,
  add column if not exists presented_correct_answer text
    check (presented_correct_answer is null or presented_correct_answer in ('A','B'));

CREATE OR REPLACE FUNCTION public.get_next_question_server(p_user_id uuid, p_attempt_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_attempt public.challenge_attempts%rowtype;
  v_question public.questions%rowtype;
  v_delivery_id uuid;
  v_seconds integer;
  v_now timestamptz := clock_timestamp();
  v_section text;
  v_position integer;
  v_round_number integer;
  v_expected_order integer;
  v_cfg public.challenge_definitions%rowtype;
  v_candidate_key text;
  v_candidate_text text;
  v_rendered_text text;
  v_rendered_correct text;
begin
  if p_user_id is null or p_attempt_id is null then
    raise exception 'invalid_request' using errcode='22023';
  end if;

  select * into v_attempt
  from public.challenge_attempts
  where id=p_attempt_id and user_id=p_user_id
  for update;

  if not found then raise exception 'attempt_not_found' using errcode='P0002'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'attempt_not_active' using errcode='55000'; end if;
  if v_attempt.challenge_type not in ('daily','thursday') then raise exception 'invalid_request' using errcode='22023'; end if;

  if v_attempt.challenge_type='thursday' then
    select * into v_cfg from public.challenge_definitions
    where challenge_type='thursday' and status in ('ready','active');
    if not found then raise exception 'competition_not_ready' using errcode='55000'; end if;
    if extract(isodow from v_now at time zone 'Asia/Baghdad')::smallint <> v_cfg.weekday_iso
       or (v_now at time zone 'Asia/Baghdad')::time < v_cfg.opens_at
       or (v_now at time zone 'Asia/Baghdad')::time >= v_cfg.closes_at then
      raise exception 'competition_closed' using errcode='55000';
    end if;
  end if;

  if v_attempt.challenge_type='daily' then
    if v_attempt.total_answers >= 200 then
      update public.challenge_attempts
      set status='completed', eligible=(correct_count>=50),
          completed_at=coalesce(completed_at,now()), updated_at=now()
      where id=p_attempt_id;
      update public.challenge_sessions
      set status='finished', ended_at=coalesce(ended_at,now())
      where attempt_id=p_attempt_id and user_id=p_user_id and status='active';
      return jsonb_build_object('ok',true,'complete',true,
        'message','daily_bank_completed','rounds_completed',8);
    end if;

    v_round_number := floor(v_attempt.total_answers::numeric / 25)::integer + 1;
    v_position := v_attempt.total_answers % 25;

    if v_position between 0 and 4 then
      v_section := 'general';
      v_expected_order := ((v_round_number - 1) * 5) + v_position + 1;
    elsif v_position between 5 and 9 then
      v_section := 'riddles';
      v_expected_order := ((v_round_number - 1) * 5) + (v_position - 4);
    elsif v_position between 10 and 19 then
      v_section := 'games';
      v_expected_order := ((v_round_number - 1) * 10) + (v_position - 9);
    else
      v_section := 'cities';
      v_expected_order := ((v_round_number - 1) * 5) + (v_position - 19);
    end if;

    update public.question_deliveries
    set consumed_at=v_now
    where attempt_id=p_attempt_id and user_id=p_user_id
      and consumed_at is null and expires_at<=v_now;

    select q.* into v_question
    from public.questions q
    where q.is_active
      and q.challenge_type='daily'
      and q.section_key=v_section
      and q.question_order=v_expected_order
      and not exists (
        select 1 from public.question_deliveries d
        where d.attempt_id=p_attempt_id and d.question_id=q.id
          and d.consumed_at is null and d.expires_at>v_now
      )
    order by q.id
    limit 1;

  else
    update public.question_deliveries
    set consumed_at=v_now
    where attempt_id=p_attempt_id and user_id=p_user_id
      and consumed_at is null and expires_at<=v_now;

    select q.* into v_question
    from public.questions q
    where q.is_active
      and q.challenge_type='thursday'
      and q.section_key='thursday'
      and not exists (
        select 1 from public.answer_events ae
        where ae.attempt_id=p_attempt_id and ae.question_id=q.id
      )
      and not exists (
        select 1 from public.question_deliveries d
        where d.attempt_id=p_attempt_id and d.question_id=q.id
          and d.consumed_at is null and d.expires_at>v_now
      )
    order by q.question_order nulls last,q.id
    limit 1;
  end if;

  if not found then
    return jsonb_build_object('ok',true,'complete',false,
      'message','question_bank_incomplete',
      'required_section',coalesce(v_section,v_attempt.challenge_type),
      'required_order',v_expected_order);
  end if;

  v_seconds := 20;

  if v_question.option_a in ('نعم','لا') and v_question.option_b in ('نعم','لا')
     and v_question.option_c in ('نعم','لا') and v_question.option_d in ('نعم','لا') then
    v_rendered_text := v_question.question_text;
    v_candidate_text := case upper(v_question.correct_answer)
      when 'A' then v_question.option_a when 'B' then v_question.option_b
      when 'C' then v_question.option_c when 'D' then v_question.option_d end;
    v_rendered_correct := case when v_candidate_text='نعم' then 'A' else 'B' end;
  else
    v_candidate_key := (array['A','B','C','D'])[1+floor(random()*4)::integer];
    v_candidate_text := case v_candidate_key
      when 'A' then v_question.option_a when 'B' then v_question.option_b
      when 'C' then v_question.option_c when 'D' then v_question.option_d end;
    v_rendered_text := 'هل '||coalesce(v_candidate_text,'')||
      ' هي الإجابة الصحيحة عن السؤال: '||v_question.question_text||'؟';
    v_rendered_correct := case when v_candidate_key=upper(v_question.correct_answer) then 'A' else 'B' end;
  end if;

  insert into public.question_deliveries(user_id,attempt_id,question_id,issued_at,expires_at,presented_question_text,presented_correct_answer)
  values(p_user_id,p_attempt_id,v_question.id,v_now,v_now+make_interval(secs=>20),v_rendered_text,v_rendered_correct)
  returning id into v_delivery_id;

  return jsonb_build_object(
    'ok',true,'complete',false,'delivery_id',v_delivery_id,
    'question_id',v_question.id,'question_text',v_rendered_text,
    'option_a','نعم','option_b','لا',
    'option_c',null,'option_d',null,
    'category',v_question.category,'section_key',v_question.section_key,
    'question_order',v_question.question_order,'timer_seconds',20,
    'round_number',case when v_attempt.challenge_type='daily' then v_round_number else null end,
    'issued_at',v_now,'expires_at',v_now+make_interval(secs=>v_seconds)
  );
end;
$function$
;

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
  v_round_has_wrong boolean := false;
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
    v_correct := upper(trim(p_answer))=upper(trim(v_delivery.presented_correct_answer));
  end if;

  v_new_total := v_attempt.total_answers+1;
  v_new_incorrect := v_attempt.incorrect_count+case when v_correct then 0 else 1 end;
  v_new_status := v_attempt.status;
  v_next_index := v_attempt.current_question_index+1;
  v_today := v_attempt.challenge_date;

  if v_attempt.challenge_type='daily' then
    v_round_number := floor(v_attempt.total_answers::numeric/25)::integer+1;
    if not v_correct then
      v_round_lost := true;
    end if;
    if (v_new_total % 25)=0 then
      v_round_completed := true;
    end if;

    if v_new_total>=200 then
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

  if v_attempt.challenge_type='daily' and v_round_completed then
    select exists (
      select 1 from public.answer_events
      where attempt_id=p_attempt_id and user_id=p_user_id
        and round_number=v_round_number and is_correct=false
    ) into v_round_has_wrong;
  end if;

  -- Daily earnings are banked only when the entire 25-question round is completed.
  -- A failed round earns zero; previously completed rounds remain untouched.
  if v_attempt.challenge_type='daily' and v_round_completed and not exists (
    select 1 from public.answer_events
    where attempt_id=p_attempt_id and user_id=p_user_id
      and round_number=v_round_number and is_correct=false
  ) then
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
        when v_attempt.challenge_type='daily'
          then (eligible or (v_attempt.correct_count+case when v_correct then 1 else 0 end)>=50)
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
    'is_correct',v_correct,'is_timeout',v_timeout,'correct_answer',v_delivery.presented_correct_answer,'status',v_new_status,
    'round_lost',v_round_lost,'round_failed',v_round_has_wrong,'round_completed',v_round_completed,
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
;
