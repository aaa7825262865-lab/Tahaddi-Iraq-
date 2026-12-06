-- Keep challenge sessions alive while the user is actively receiving and answering questions.
-- The interruption monitor expires only genuinely inactive sessions.
create or replace function private.touch_challenge_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.challenge_sessions
  set last_activity_at = clock_timestamp(),
      interruption_stage = 0,
      interruption_stage_started_at = null
  where attempt_id = new.attempt_id
    and user_id = new.user_id
    and status = 'active';
  return new;
end;
$$;

drop trigger if exists trg_touch_challenge_session_answer on public.answer_events;
create trigger trg_touch_challenge_session_answer
after insert on public.answer_events
for each row execute function private.touch_challenge_session();

drop trigger if exists trg_touch_challenge_session_question on public.question_deliveries;
create trigger trg_touch_challenge_session_question
after insert on public.question_deliveries
for each row execute function private.touch_challenge_session();
