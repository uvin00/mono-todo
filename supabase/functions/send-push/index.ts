import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { JWT } from 'https://esm.sh/google-auth-library@9'

Deno.serve(async (req) => {
  try {
    const payload = await req.json()
    const table = payload.table // 'todo_interactions' 또는 'follows'
    const record = payload.record ?? payload

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    // 보낸 사람 닉네임 조회 함수
    const getSenderName = async (senderId?: string) => {
      if (!senderId) return '친구'
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', senderId)
        .single()
      return data?.nickname ?? data?.username ?? data?.name ?? '친구'
    }

    let targetUserId = record.user_id
    let title = record.title ?? 'mono todo'
    let body = record.body ?? '새로운 알림이 도착했습니다.'

    // 1) todo_interactions (콕 찌르기 remind / 이모지 반응 reaction)
    if (table === 'todo_interactions') {
      targetUserId = record.receiver_id
      if (!targetUserId || targetUserId === record.sender_id) {
        return new Response(JSON.stringify({ message: 'Skipped' }), { status: 200 })
      }

      const senderName = await getSenderName(record.sender_id)
      const todoTitle = record.todo_title ? `'${record.todo_title}'` : '할 일'

      if (record.type === 'remind') {
        // 👇 리마인드(콕 찌르기) 멘트 수정 구간
        title = '리마인드'
        body = `${senderName} 님이 ${todoTitle}을 리마인드 했어요.`
      } else if (record.type === 'reaction') {
        // 👇 이모지 반응 멘트 수정 구간
        const emoji = record.emoji ?? '👏'
        title = '새 반응'
        body = `${senderName} 님이 ${todoTitle}에 ${emoji} 를 보냈어요.`
      } else {
        title = '할 일 알림'
        body = `${senderName} 님이 ${todoTitle}에 반응을 남겼어요.`
      }
    }

    // 2) follows (팔로우 요청 / 팔로우)
    if (table === 'follows') {
      targetUserId = record.following_id
      if (!targetUserId || targetUserId === record.follower_id) {
        return new Response(JSON.stringify({ message: 'Skipped' }), { status: 200 })
      }

      const senderName = await getSenderName(record.follower_id)

      if (record.status === 'pending') {
        // 👇 팔로우 요청 멘트 수정 구간
        title = '팔로우 요청'
        body = `${senderName} 님이 팔로우를 요청했어요.`
      } else {
        // 👇 팔로우 수락/완료 멘트 수정 구간
        title = '새 팔로워'
        body = `${senderName} 님이 회원님을 팔로우하기 시작했어요.`
      }
    }

    if (!targetUserId) {
      return new Response(JSON.stringify({ message: 'No target user_id' }), { status: 200 })
    }

    const serviceAccount = JSON.parse(Deno.env.get('FIREBASE_SERVICE_ACCOUNT')!)
    const jwtClient = new JWT({
      email: serviceAccount.client_email,
      key: serviceAccount.private_key,
      scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
    })
    const { access_token } = await jwtClient.authorize()

    const { data: tokens, error } = await supabase
      .from('user_push_tokens')
      .select('token')
      .eq('user_id', targetUserId)

    if (error) throw error
    if (!tokens || tokens.length === 0) {
      return new Response(JSON.stringify({ message: 'No tokens found' }), { status: 200 })
    }

    const results = await Promise.all(
      tokens.map(({ token }) =>
        fetch(
          `https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${access_token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token,
                notification: { title, body },
                android: { priority: 'high' },
              },
            }),
          }
        ).then((r) => r.json())
      )
    )

    return new Response(JSON.stringify({ results }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      headers: { 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})