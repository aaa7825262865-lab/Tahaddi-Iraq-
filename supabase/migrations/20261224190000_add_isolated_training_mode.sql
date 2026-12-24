-- Isolated training mode: additive objects only. Does not touch challenge, wallet, or withdrawal data.
create table if not exists public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','finished')),
  answered_count integer not null default 0 check (answered_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.training_question_deliveries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id bigint not null references public.questions(id),
  correct_answer text not null check (correct_answer in ('A','B','C','D')),
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create table if not exists public.training_answer_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  delivery_id uuid not null unique references public.training_question_deliveries(id) on delete cascade,
  answer text,
  is_correct boolean not null default false,
  is_timeout boolean not null default false,
  request_id text not null,
  created_at timestamptz not null default now(),
  constraint training_answer_request_unique unique(user_id, request_id),
  constraint training_answer_valid_choice check (answer is null or answer in ('A','B','C','D'))
);

create index if not exists training_sessions_user_active_idx
  on public.training_sessions(user_id, status, created_at desc);
create index if not exists training_deliveries_session_idx
  on public.training_question_deliveries(session_id, user_id);
create index if not exists training_answers_session_idx
  on public.training_answer_events(session_id, user_id);

alter table public.training_sessions enable row level security;
alter table public.training_question_deliveries enable row level security;
alter table public.training_answer_events enable row level security;
revoke all on public.training_sessions, public.training_question_deliveries, public.training_answer_events from anon, authenticated;

create or replace function public.training_start_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_id uuid;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  insert into public.training_sessions(user_id) values(v_user) returning id into v_id;
  return jsonb_build_object('session_id',v_id,'answered_count',0);
end;
$$;

create or replace function public.training_get_question(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_session public.training_sessions%rowtype;
  v_question public.questions%rowtype;
  v_delivery uuid;
  v_now timestamptz := clock_timestamp();
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  select * into v_session from public.training_sessions
    where id=p_session_id and user_id=v_user for update;
  if not found or v_session.status <> 'active' then raise exception 'training_session_inactive' using errcode='55000'; end if;

  update public.training_question_deliveries set consumed_at=v_now
    where session_id=p_session_id and user_id=v_user and consumed_at is null and expires_at<=v_now;

  select q.* into v_question
    from public.questions q
    where q.is_active
      and nullif(trim(q.question_text),'') is not null
      and nullif(trim(q.option_a),'') is not null
      and nullif(trim(q.option_b),'') is not null
      and not exists (
        select 1 from public.training_answer_events e
        join public.training_question_deliveries d on d.id=e.delivery_id
        where e.session_id=p_session_id and e.user_id=v_user and d.question_id=q.id
      )
      and not exists (
        select 1 from public.training_question_deliveries d
        where d.session_id=p_session_id and d.user_id=v_user
          and d.question_id=q.id and d.consumed_at is null and d.expires_at>v_now
      )
    order by random() limit 1;

  if not found then
    update public.training_sessions set status='finished',updated_at=now()
      where id=p_session_id and user_id=v_user;
    return jsonb_build_object('complete',true,'message','training_question_bank_complete');
  end if;

  insert into public.training_question_deliveries(session_id,user_id,question_id,correct_answer,expires_at)
    values(p_session_id,v_user,v_question.id,v_question.correct_answer,v_now+interval '15 seconds')
    returning id into v_delivery;

  return jsonb_build_object(
    'complete',false,'delivery_id',v_delivery,'question_text',v_question.question_text,
    'option_a',v_question.option_a,'option_b',v_question.option_b,
    'option_c',v_question.option_c,'option_d',v_question.option_d,
    'category',v_question.category,'timer_seconds',15,
    'answered_count',v_session.answered_count
  );
end;
$$;

create or replace function public.training_submit_answer(
  p_session_id uuid, p_delivery_id uuid, p_answer text, p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_session public.training_sessions%rowtype;
  v_delivery public.training_question_deliveries%rowtype;
  v_correct boolean := false;
  v_timeout boolean := false;
  v_count integer;
  v_existing public.training_answer_events%rowtype;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if p_session_id is null or p_delivery_id is null
     or p_request_id is null or length(trim(p_request_id))<8 or length(trim(p_request_id))>120
     or (p_answer is not null and upper(trim(p_answer)) not in ('A','B','C','D')) then
    raise exception 'invalid_training_answer' using errcode='22023';
  end if;

  select * into v_existing from public.training_answer_events
    where user_id=v_user and request_id=trim(p_request_id);
  if found then
    return jsonb_build_object('ok',true,'duplicate',true,'is_correct',v_existing.is_correct);
  end if;

  select * into v_session from public.training_sessions
    where id=p_session_id and user_id=v_user for update;
  if not found or v_session.status <> 'active' then raise exception 'training_session_inactive' using errcode='55000'; end if;

  select * into v_delivery from public.training_question_deliveries
    where id=p_delivery_id and session_id=p_session_id and user_id=v_user for update;
  if not found then raise exception 'training_delivery_not_found' using errcode='P0002'; end if;
  if v_delivery.consumed_at is not null then raise exception 'training_delivery_used' using errcode='55000'; end if;

  v_timeout := clock_timestamp()>v_delivery.expires_at;
  if p_answer is null and not v_timeout then
    raise exception 'training_answer_required' using errcode='22023';
  end if;
  if not v_timeout and p_answer is not null then
    v_correct := upper(trim(p_answer))=v_delivery.correct_answer;
  end if;

  insert into public.training_answer_events(user_id,session_id,delivery_id,answer,is_correct,is_timeout,request_id)
    values(v_user,p_session_id,p_delivery_id,
      case when v_timeout then null else upper(trim(p_answer)) end,
      v_correct,v_timeout,trim(p_request_id));

  update public.training_question_deliveries set consumed_at=clock_timestamp() where id=p_delivery_id;
  update public.training_sessions set answered_count=answered_count+1,updated_at=now()
    where id=p_session_id returning answered_count into v_count;

  return jsonb_build_object('ok',true,'duplicate',false,'is_correct',v_correct,
    'correct_answer',v_delivery.correct_answer,'answered_count',v_count);
end;
$$;

create or replace function public.training_fifty_fifty(p_delivery_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_delivery public.training_question_deliveries%rowtype;
  v_wrong text[];
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  select * into v_delivery from public.training_question_deliveries
    where id=p_delivery_id and user_id=v_user and consumed_at is null and expires_at>clock_timestamp();
  if not found then raise exception 'training_delivery_not_found' using errcode='P0002'; end if;
  select array_agg(choice) into v_wrong
    from (select choice from unnest(array['A','B','C','D']::text[]) as choices(choice)
      where choice<>v_delivery.correct_answer order by random() limit 2) selected;
  return jsonb_build_object('wrong_choices',to_jsonb(v_wrong));
end;
$$;

revoke all on function public.training_start_session() from public, anon;
revoke all on function public.training_get_question(uuid) from public, anon;
revoke all on function public.training_submit_answer(uuid,uuid,text,text) from public, anon;
revoke all on function public.training_fifty_fifty(uuid) from public, anon;
grant execute on function public.training_start_session() to authenticated;
grant execute on function public.training_get_question(uuid) to authenticated;
grant execute on function public.training_submit_answer(uuid,uuid,text,text) to authenticated;
grant execute on function public.training_fifty_fifty(uuid) to authenticated;
