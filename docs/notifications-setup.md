# 通知（Web Push）のセットアップ

Settings →「通知」で登録した文言を、毎日指定した時刻（日本時間）に届ける機能の初期設定。最初に一度だけ行う。

```
Supabase の定期実行（毎分） ─ 送る時刻の通知があるときだけ ─→ POST /api/notifications/send
                                                              └→ Apple / Google のプッシュ配信 → 端末
```

## 1. 環境変数

Vercel の Settings → Environment Variables（Production）に登録し、再デプロイする。値はリポジトリに書かない。

| 名前 | 値 |
|---|---|
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | `npx web-push generate-vapid-keys` で作る鍵の組 |
| `CRON_SECRET` | `openssl rand -hex 32` などで作る長い乱数 |

VAPID の鍵を後から変えると、登録済みの端末には届かなくなる（各端末で通知をオフ→オンし直せば復旧する）。

## 2. Supabase の定期実行

1 のデプロイが終わってから、Supabase の SQL Editor で実行する。`<CRON_SECRET>` は 1 と同じ値に置き換える。

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<CRON_SECRET>', 'stoic_diary_cron_secret');

-- 毎分確認し、送る時刻になった通知があるときだけアプリを呼ぶ
select cron.schedule('stoic-diary-notifications', '* * * * *', $$
  select net.http_post(
    url := 'https://stoic-diary.vercel.app/api/notifications/send',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'stoic_diary_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  )
  where exists (
    select 1 from public."Notification"
    where enabled and "nextSendAt" <= (now() at time zone 'utc')
  )
$$);

-- 実行履歴が溜まり続けないよう、7 日より古いものを毎日消す
select cron.schedule('stoic-diary-cron-cleanup', '0 18 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '7 days'
$$);
```

## 3. 端末の登録

iPhone（iOS 16.4 以降）は、Safari で「ホーム画面に追加」したアイコンから開き、Settings → 通知 →「この端末で通知を受け取る」をオンにする。「テスト通知を送る」で確認できる。

## 届かないとき

- テスト通知も届かない: 端末の「設定」→「通知」→「Stoic Diary」と、集中モードを確認する。
- テスト通知は届くが、時刻になっても届かない: SQL Editor で定期実行の結果を確認する。

```sql
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
select status_code, content, created from net._http_response order by created desc limit 5;  -- 401 なら CRON_SECRET の不一致
```

「習慣が0に戻りそうなとき…」の通知は、このままだと今日で 0 に戻る習慣があるときだけ届く。

30 分以上遅れた通知は送らず、次の日に回す。止めるときは `select cron.unschedule('stoic-diary-notifications');`。
