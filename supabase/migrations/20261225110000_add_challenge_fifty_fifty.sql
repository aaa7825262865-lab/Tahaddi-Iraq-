-- Secure server-side 50/50 assistance for daily and Thursday challenge deliveries.
create or replace function public.challenge_fifty_fifty(
  p_attempt_id bigint,
  p_delivery_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.challenge_attempts%rowtype;
  v_delivery public.question_deliveries%rowtype;
  v_question public.questions%rowtype;
  v_wrong text[];
begin
  if v_user is null then
    raise exception 'unauthorized' using errcode='28000';
  end if;
  if p_attempt_id is null or p_delivery_id is null then
    raise exception 'invalid_request' using errcode='22023';
  end if;

  select * into v_attempt
  from public.challenge_attempts
  where id=p_attempt_id and user_id=v_user
  for update;
  if not found or v_attempt.status <> 'in_progress' then
    raise exception 'attempt_not_active' using errcode='55000';
  end if;

  select * into v_delivery
  from public.question_deliveries
  where id=p_delivery_id
    and user_id=v_user
    and attempt_id=p_attempt_id
    and consumed_at is null
    and expires_at > clock_timestamp()
  for update;
  if not found then
    raise exception 'delivery_not_available' using errcode='55000';
  end if;

  select * into v_question
  from public.questions
  where id=v_delivery.question_id and is_active=true;
  if not found then
    raise exception 'question_not_found' using errcode='P0002';
  end if;

  select array_agg(choice order by random()) into v_wrong
  from (
    select choice
    from (values
      ('A', v_question.option_a),
      ('B', v_question.option_b),
      ('C', v_question.option_c),
      ('D', v_question.option_d)
    ) as options(choice, answer_text)
    where nullif(trim(answer_text),'') is not null
      and choice <> upper(trim(v_question.correct_answer))
    order by random()
    limit 2
  ) selected;

  if coalesce(array_length(v_wrong,1),0) <> 2 then
    raise exception 'question_has_insufficient_choices' using errcode='22023';
  end if;

  return jsonb_build_object('wrong_choices',to_jsonb(v_wrong));
end;
$$;

revoke all on function public.challenge_fifty_fifty(bigint,uuid) from public, anon;
grant execute on function public.challenge_fifty_fifty(bigint,uuid) to authenticated;
