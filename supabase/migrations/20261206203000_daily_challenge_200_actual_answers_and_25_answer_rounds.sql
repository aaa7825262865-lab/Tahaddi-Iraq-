-- Daily challenge: exactly 200 submitted answers, grouped into eight 25-answer rounds.
-- A wrong answer forfeits only the current round's 200-IQD earnings; it does not skip questions.
do $$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('public.submit_answer_server(uuid,bigint,bigint,uuid,text,text,text)'::regprocedure)
    into v_def;

  v_old := '  v_round_lost boolean := false;' || E'\n' ||
           '  v_round_completed boolean := false;';
  v_new := '  v_round_lost boolean := false;' || E'\n' ||
           '  v_round_completed boolean := false;' || E'\n' ||
           '  v_round_has_wrong boolean := false;';
  if position(v_old in v_def)=0 then raise exception 'daily_submit_marker_1_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '    v_round_number := floor(v_attempt.current_question_index::numeric/25)::integer+1;';
  v_new := '    v_round_number := floor(v_attempt.total_answers::numeric/25)::integer+1;';
  if position(v_old in v_def)=0 then raise exception 'daily_submit_marker_2_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '    if not v_correct then' || E'\n' ||
           '      v_round_lost := true;' || E'\n' ||
           '      -- One wrong answer forfeits this 25-question round only.' || E'\n' ||
           '      v_next_index := v_round_number*25;' || E'\n' ||
           '    elsif (v_attempt.current_question_index % 25)=24 then' || E'\n' ||
           '      v_round_completed := true;' || E'\n' ||
           '    end if;';
  v_new := '    if not v_correct then' || E'\n' ||
           '      v_round_lost := true;' || E'\n' ||
           '    end if;' || E'\n' ||
           '    if (v_new_total % 25)=0 then' || E'\n' ||
           '      v_round_completed := true;' || E'\n' ||
           '    end if;';
  if position(v_old in v_def)=0 then raise exception 'daily_submit_marker_3_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '    if v_next_index>=200 then';
  v_new := '    if v_new_total>=200 then';
  if position(v_old in v_def)=0 then raise exception 'daily_submit_marker_4_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '  if v_attempt.challenge_type=''daily'' and v_round_completed then';
  v_new := '  if v_attempt.challenge_type=''daily'' and v_round_completed and not exists (' || E'\n' ||
           '    select 1 from public.answer_events' || E'\n' ||
           '    where attempt_id=p_attempt_id and user_id=p_user_id' || E'\n' ||
           '      and round_number=v_round_number and is_correct=false' || E'\n' ||
           '  ) then';
  if position(v_old in v_def)=0 then raise exception 'daily_submit_marker_5_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '  update public.question_deliveries' || E'\n' ||
           '  set consumed_at=clock_timestamp()' || E'\n' ||
           '  where id=p_delivery_id;';
  v_new := v_old || E'\n\n' ||
           '  if v_attempt.challenge_type=''daily'' and v_round_completed then' || E'\n' ||
           '    select exists (' || E'\n' ||
           '      select 1 from public.answer_events' || E'\n' ||
           '      where attempt_id=p_attempt_id and user_id=p_user_id' || E'\n' ||
           '        and round_number=v_round_number and is_correct=false' || E'\n' ||
           '    ) into v_round_has_wrong;' || E'\n' ||
           '  end if;';
  if position(v_old in v_def)=0 then raise exception 'daily_submit_marker_6_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '''round_lost'',v_round_lost,''round_completed'',v_round_completed,';
  v_new := '''round_lost'',v_round_lost,''round_failed'',v_round_has_wrong,''round_completed'',v_round_completed,';
  if position(v_old in v_def)=0 then raise exception 'daily_submit_marker_7_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  execute v_def;

  select pg_get_functiondef('public.get_next_question_server(uuid,bigint)'::regprocedure)
    into v_def;
  v_old := '    if v_attempt.current_question_index >= 200 then';
  v_new := '    if v_attempt.total_answers >= 200 then';
  if position(v_old in v_def)=0 then raise exception 'daily_next_marker_1_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '    v_round_number := floor(v_attempt.current_question_index::numeric / 25)::integer + 1;' || E'\n' ||
           '    v_position := v_attempt.current_question_index % 25;';
  v_new := '    v_round_number := floor(v_attempt.total_answers::numeric / 25)::integer + 1;' || E'\n' ||
           '    v_position := v_attempt.total_answers % 25;';
  if position(v_old in v_def)=0 then raise exception 'daily_next_marker_2_not_found'; end if;
  v_def := replace(v_def,v_old,v_new);
  execute v_def;
end $$;
