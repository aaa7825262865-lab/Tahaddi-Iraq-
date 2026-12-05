CREATE OR REPLACE FUNCTION public.request_withdrawal_server(p_user_id uuid, p_amount integer, p_method text, p_account_details text, p_request_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_wallet public.wallets%rowtype; v_request_id bigint;
begin
 if p_user_id is null or p_amount is null or p_amount < 25000
 or p_method not in ('zain_cash','mastercard')
 or p_account_details is null or length(trim(p_account_details)) < 2
 or length(trim(p_account_details)) > 300
 or p_request_key is null or length(trim(p_request_key)) < 8
 or length(trim(p_request_key)) > 120 then
  raise exception 'invalid_withdrawal_request' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':withdrawal',0));
 if not exists(select 1 from public.profiles where id=p_user_id and verified_phone is not null and phone_verified_at is not null) then
  raise exception 'verified_phone_required' using errcode='42501';
 end if;
 if not exists(select 1 from public.competition_winners where user_id=p_user_id and prize_credited_at is not null)
 and not exists(select 1 from public.daily_competition_winners where user_id=p_user_id and prize_credited_at is not null) then
  raise exception 'withdrawal_only_for_competition_winners' using errcode='42501';
 end if;
 if exists(select 1 from public.withdrawal_requests where user_id=p_user_id and status in ('pending','approved')) then
  raise exception 'withdrawal_already_pending' using errcode='55000';
 end if;
 select * into v_wallet from public.wallets where user_id=p_user_id for update;
 if not found then raise exception 'wallet_not_found' using errcode='P0002'; end if;
 if v_wallet.prize_balance < p_amount then raise exception 'insufficient_prize_balance' using errcode='22023'; end if;
 update public.wallets set prize_balance=prize_balance-p_amount,updated_at=clock_timestamp() where user_id=p_user_id;
 insert into public.wallet_transactions(user_id,wallet_type,amount,reason,reference_type,idempotency_key,metadata)
 values(p_user_id,'prize',-p_amount,'withdrawal_reserved','withdrawal',p_request_key,jsonb_build_object('method',p_method))
 on conflict(idempotency_key) do nothing;
 if not found then raise exception 'duplicate_request' using errcode='23505'; end if;
 insert into public.withdrawal_requests(user_id,amount,method,account_details,status)
 values(p_user_id,p_amount,p_method,trim(p_account_details),'pending') returning id into v_request_id;
 insert into public.withdrawal_audit(withdrawal_request_id,actor_user_id,action,old_status,new_status,notes)
 values(v_request_id,p_user_id,'requested',null,'pending','Withdrawal amount reserved from competition prize balance');
 return jsonb_build_object('ok',true,'withdrawal_id',v_request_id,'status','pending','amount',p_amount);
end;
$function$
