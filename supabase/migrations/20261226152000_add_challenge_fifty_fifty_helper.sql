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
  v_correct text;
  v_wrong text[];
begin
  if v_user is null then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  select *
    into v_attempt
    from public.challenge_attempts
   where id = p_attempt_id
     and user_id = v_user
     and status = 'in_progress';

  if not found then
    raise exception 'attempt_not_active' using errcode = 'P0002';
  end if;

  select *
    into v_delivery
    from public.question_deliveries
   where id = p_delivery_id
     and attempt_id = p_attempt_id
     and user_id = v_user
     and consumed_at is null
     and expires_at > clock_timestamp();

  if not found then
    raise exception 'question_delivery_not_found' using errcode = 'P0002';
  end if;

  v_correct := v_delivery.presented_correct_answer;

  if v_correct is null then
    select q.correct_answer
      into v_correct
      from public.questions q
     where q.id = v_delivery.question_id;
  end if;

  if v_correct not in ('A', 'B', 'C', 'D') then
    raise exception 'correct_answer_unavailable' using errcode = '22023';
  end if;

  select array_agg(choice)
    into v_wrong
    from (
      select choice
        from unnest(array['A','B','C','D']::text[]) as choices(choice)
       where choice <> v_correct
       order by random()
       limit 2
    ) selected;

  return jsonb_build_object('wrong_choices', to_jsonb(v_wrong));
end;
$$;

revoke all on function public.challenge_fifty_fifty(bigint, uuid) from public;
revoke all on function public.challenge_fifty_fifty(bigint, uuid) from anon;
grant execute on function public.challenge_fifty_fifty(bigint, uuid) to authenticated;
