-- Daily expiry of non-withdrawable challenge balances at midnight Asia/Baghdad.
create schema if not exists private;

CREATE OR REPLACE FUNCTION private.expire_challenge_balances()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (clock_timestamp() at time zone 'Asia/Baghdad')::date;
  v_exp record;
  v_tx_id bigint;
  v_count integer := 0;
begin
  for v_exp in
    select wt.user_id,wt.wallet_type,
      wt.metadata->>'challenge_type' as challenge_type,
      (wt.metadata->>'challenge_date')::date as challenge_date,
      sum(wt.amount)::integer as amount
    from public.wallet_transactions wt
    where wt.wallet_type in ('question','thursday_question')
      and wt.metadata->>'challenge_type' in ('daily','thursday')
      and wt.metadata ? 'challenge_date'
      and (wt.metadata->>'challenge_date')::date < v_today
    group by wt.user_id,wt.wallet_type,
      wt.metadata->>'challenge_type',(wt.metadata->>'challenge_date')::date
    having sum(wt.amount)>0
  loop
    v_tx_id := null;
    insert into public.wallet_transactions(
      user_id,wallet_type,amount,reason,reference_type,reference_id,idempotency_key,metadata
    )
    values(
      v_exp.user_id,v_exp.wallet_type,-v_exp.amount,'challenge_balance_expired',
      'challenge_balance',v_exp.challenge_type||':'||v_exp.challenge_date::text,
      'challenge-expiry:'||v_exp.user_id::text||':'||v_exp.wallet_type||':'||v_exp.challenge_date::text,
      jsonb_build_object('challenge_type',v_exp.challenge_type,
        'challenge_date',v_exp.challenge_date,'expired_on',v_today)
    )
    on conflict (idempotency_key) do nothing
    returning id into v_tx_id;

    if v_tx_id is not null then
      if v_exp.wallet_type='question' then
        update public.wallets
        set question_balance=greatest(0,question_balance-v_exp.amount),updated_at=now()
        where user_id=v_exp.user_id;
      else
        update public.wallets
        set thursday_question_balance=greatest(0,thursday_question_balance-v_exp.amount),updated_at=now()
        where user_id=v_exp.user_id;
      end if;
      v_count := v_count+1;
    end if;
  end loop;
  return v_count;
end;
$function$


revoke all on function private.expire_challenge_balances() from public,anon,authenticated;
select cron.unschedule(jobid) from cron.job where jobname='challenge-internal-balance-daily-expiry';
select cron.schedule('challenge-internal-balance-daily-expiry','0 21 * * *','select private.expire_challenge_balances();');
