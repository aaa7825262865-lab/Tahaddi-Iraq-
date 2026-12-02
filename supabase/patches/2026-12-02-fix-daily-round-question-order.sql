-- REVIEW PATCH ONLY — DO NOT APPLY DIRECTLY TO PRODUCTION.
-- Purpose: map each of the eight daily rounds to its own 25-question slice.
-- Current daily bank: general 40, riddles 40, games 80, cities 40 (200 total).
-- A wrong answer resets current_question_index to the start of the SAME round;
-- the next question must therefore use that round's question_order offset.

CREATE OR REPLACE FUNCTION public.get_next_question_server(
  p_user_id uuid,
  p_attempt_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_attempt public.challenge_attempts%rowtype;
  v_question public.questions%rowtype;
  v_delivery_id uuid;
  v_seconds integer;
  v_now timestamptz := clock_timestamp();
  v_section text;
  v_round_index integer;
  v_round_number integer;
  v_expected_order integer;
  v_cfg public.challenge_definitions%rowtype;
BEGIN
  IF p_user_id IS NULL OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'invalid_request' USING errcode='22023';
  END IF;

  SELECT * INTO v_attempt
  FROM public.challenge_attempts
  WHERE id=p_attempt_id AND user_id=p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'attempt_not_found' USING errcode='P0002';
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'attempt_not_active' USING errcode='55000';
  END IF;

  IF v_attempt.challenge_type NOT IN ('daily','thursday') THEN
    RAISE EXCEPTION 'invalid_request' USING errcode='22023';
  END IF;

  IF v_attempt.challenge_type='thursday' THEN
    SELECT * INTO v_cfg
    FROM public.challenge_definitions
    WHERE challenge_type=v_attempt.challenge_type
      AND status IN ('ready','active');

    IF NOT FOUND THEN
      RAISE EXCEPTION 'competition_not_ready' USING errcode='55000';
    END IF;

    IF extract(isodow FROM v_now AT TIME ZONE 'Asia/Baghdad')::smallint <> v_cfg.weekday_iso
       OR (v_now AT TIME ZONE 'Asia/Baghdad')::time < v_cfg.opens_at
       OR (v_now AT TIME ZONE 'Asia/Baghdad')::time >= v_cfg.closes_at THEN
      RAISE EXCEPTION 'competition_closed' USING errcode='55000';
    END IF;
  END IF;

  IF v_attempt.challenge_type='daily' THEN
    IF v_attempt.current_question_index >= 200 THEN
      UPDATE public.challenge_attempts
      SET status='completed',
          eligible=(correct_count >= 50),
          completed_at=coalesce(completed_at,now()),
          updated_at=now()
      WHERE id=p_attempt_id;

      UPDATE public.challenge_sessions
      SET status='finished',
          ended_at=coalesce(ended_at,now())
      WHERE attempt_id=p_attempt_id
        AND user_id=p_user_id
        AND status='active';

      RETURN jsonb_build_object(
        'ok',true,
        'complete',true,
        'message','daily_bank_completed',
        'rounds_completed',8
      );
    END IF;

    v_round_number := v_attempt.current_question_index / 25;
    v_round_index := v_attempt.current_question_index % 25;

    v_section := CASE
      WHEN v_round_index BETWEEN 0 AND 4 THEN 'general'
      WHEN v_round_index BETWEEN 5 AND 9 THEN 'riddles'
      WHEN v_round_index BETWEEN 10 AND 19 THEN 'games'
      ELSE 'cities'
    END;

    v_expected_order := CASE
      WHEN v_section='general' THEN (v_round_number * 5) + v_round_index + 1
      WHEN v_section='riddles' THEN (v_round_number * 5) + v_round_index - 4
      WHEN v_section='games' THEN (v_round_number * 10) + v_round_index - 9
      ELSE (v_round_number * 5) + v_round_index - 19
    END;

    UPDATE public.question_deliveries
    SET consumed_at=v_now
    WHERE attempt_id=p_attempt_id
      AND user_id=p_user_id
      AND consumed_at IS NULL
      AND expires_at <= v_now;

    SELECT * INTO v_question
    FROM public.questions q
    WHERE q.is_active
      AND q.challenge_type='daily'
      AND q.section_key=v_section
      AND q.question_order=v_expected_order
      AND NOT EXISTS (
        SELECT 1
        FROM public.question_deliveries d
        WHERE d.attempt_id=p_attempt_id
          AND d.question_id=q.id
          AND d.consumed_at IS NULL
          AND d.expires_at>v_now
      )
    ORDER BY q.id
    LIMIT 1;

  ELSIF v_attempt.challenge_type='thursday' THEN
    UPDATE public.question_deliveries
    SET consumed_at=v_now
    WHERE attempt_id=p_attempt_id
      AND user_id=p_user_id
      AND consumed_at IS NULL
      AND expires_at <= v_now;

    SELECT * INTO v_question
    FROM public.questions q
    WHERE q.is_active
      AND q.challenge_type='thursday'
      AND q.section_key='thursday'
      AND NOT EXISTS (
        SELECT 1
        FROM public.answer_events ae
        WHERE ae.attempt_id=p_attempt_id
          AND ae.question_id=q.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.question_deliveries d
        WHERE d.attempt_id=p_attempt_id
          AND d.question_id=q.id
          AND d.consumed_at IS NULL
          AND d.expires_at>v_now
      )
    ORDER BY q.question_order NULLS LAST,q.id
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok',true,
      'complete',false,
      'message','question_bank_incomplete',
      'required_section',coalesce(v_section,v_attempt.challenge_type),
      'required_order',v_expected_order
    );
  END IF;

  IF v_attempt.challenge_type='thursday' THEN
    v_seconds := v_cfg.timer_seconds;
  ELSE
    v_seconds := CASE
      WHEN v_question.section_key IN ('general','riddles') THEN 20
      WHEN v_question.section_key='games' THEN 30
      WHEN v_question.section_key='cities' THEN 10
      ELSE 15
    END;
  END IF;

  INSERT INTO public.question_deliveries(
    user_id,attempt_id,question_id,issued_at,expires_at
  )
  VALUES(
    p_user_id,p_attempt_id,v_question.id,v_now,
    v_now+make_interval(secs=>v_seconds)
  )
  RETURNING id INTO v_delivery_id;

  RETURN jsonb_build_object(
    'ok',true,
    'complete',false,
    'delivery_id',v_delivery_id,
    'question_id',v_question.id,
    'question_text',v_question.question_text,
    'option_a',v_question.option_a,
    'option_b',v_question.option_b,
    'option_c',v_question.option_c,
    'option_d',v_question.option_d,
    'category',v_question.category,
    'section_key',v_question.section_key,
    'question_order',v_question.question_order,
    'timer_seconds',v_seconds,
    'issued_at',v_now,
    'expires_at',v_now+make_interval(secs=>v_seconds)
  );
END;
$function$;

-- Read-only verification after applying this patch in an approved test environment:
-- Expected daily order by round:
--   general: 1..5, 6..10, 11..15, 16..20, 21..25, 26..30, 31..35, 36..40
--   riddles: same 8 slices of 5
--   games:   1..10, 11..20, ... 71..80
--   cities:  same 8 slices of 5
SELECT section_key, count(*) FILTER (WHERE is_active) AS active_questions,
       min(question_order) AS first_order, max(question_order) AS last_order,
       count(DISTINCT question_order) FILTER (WHERE is_active) AS distinct_orders
FROM public.questions
WHERE challenge_type='daily'
GROUP BY section_key
ORDER BY section_key;
