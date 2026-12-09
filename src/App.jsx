import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from './supabase';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Check,
  MoreHorizontal,
  Calendar as CalendarIcon,
  Users,
  Lock,
  Unlock,
  Copy,
  ArrowRight,
  Trash2,
  UserPlus,
  UserCheck,
  Clock,
  Bell,
  X,
  Pencil,
  LogOut,
  Search,
  Loader2,
  GripVertical,
  Music,
  Settings,
  Link2,
} from 'lucide-react';

// 추천 이모지 프리셋
const PRESET_EMOJIS = ['👏', '🔥', '❤️', '👍', '🎉', '🥳'];

// 초대 코드 임시 저장 키
const INVITE_STORAGE_KEY = 'mono_todo_pending_invite';

// 날짜 포맷 헬퍼 (YYYY-MM-DD)
const formatDateKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const addDays = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return formatDateKey(date);
};

const formatKoreanDate = (dateStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return `${m}월 ${d}일 (${days[date.getDay()]})`;
};

// D-Day 계산 헬퍼 (오늘 기준)
const getDDayLabel = (targetDateStr, todayDateStr) => {
  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  const [ny, nm, nd] = todayDateStr.split('-').map(Number);
  const target = new Date(ty, tm - 1, td);
  const today = new Date(ny, nm - 1, nd);
  const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'D-Day';
  if (diffDays > 0) return `D-${diffDays}`;
  return `D+${Math.abs(diffDays)}`;
};

// 순서(position) 기준 정렬 헬퍼
const sortTodos = (list) => {
  return [...list].sort((a, b) => {
    const posA = a.position ?? 0;
    const posB = b.position ?? 0;
    if (posA !== posB) return posA - posB;
    return new Date(a.created_at) - new Date(b.created_at);
  });
};

// iTunes 곡 검색 헬퍼 (배포 환경에서는 Vercel 서버 프록시 사용)
const searchItunesSongs = async (term) => {
  const encoded = encodeURIComponent(term);

  try {
    const res = await fetch(`/api/songs?term=${encoded}`);
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        return data.results || [];
      }
    }
  } catch {
    // 로컬 개발 환경 fallback
  }

  const directRes = await fetch(
    `https://itunes.apple.com/search?term=${encoded}&entity=song&limit=15&country=KR`
  );
  const directData = await directRes.json();
  return directData.results || [];
};

// URL에서 ?invite= 파라미터 추출 헬퍼
const readInviteCodeFromUrl = () => {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('invite') || '').trim().replace(/^@+/, '');
};

export default function App() {
  const todayStr = useMemo(() => formatDateKey(new Date()), []);
  const tomorrowStr = useMemo(() => addDays(todayStr, 1), [todayStr]);

  // 인증(로그인) 상태
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // 초대 링크 상태 (URL 또는 localStorage에서 복원)
  const [pendingInviteCode, setPendingInviteCode] = useState(() => {
    const fromUrl = readInviteCodeFromUrl();
    if (fromUrl) {
      try {
        localStorage.setItem(INVITE_STORAGE_KEY, fromUrl);
      } catch {
        // ignore storage errors
      }
      return fromUrl;
    }
    try {
      return localStorage.getItem(INVITE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [acceptingInvite, setAcceptingInvite] = useState(false);

  // 앱 데이터 상태
  const [myProfile, setMyProfile] = useState(null);
  const [allProfiles, setAllProfiles] = useState([]);
  const [outgoingFollows, setOutgoingFollows] = useState([]);
  const [incomingFollows, setIncomingFollows] = useState([]);
  const [todos, setTodos] = useState([]);
  const [dailySongs, setDailySongs] = useState([]);
  const [myDDay, setMyDDay] = useState(null);
  const [sentReactions, setSentReactions] = useState([]);
  const [receivedInteractions, setReceivedInteractions] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);

  // UI 상태
  const [viewMode, setViewMode] = useState('mine'); // 'mine' | 'together'
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [newTodoText, setNewTodoText] = useState('');
  const [openMenuId, setOpenMenuId] = useState(null);
  const [openTogetherMenuId, setOpenTogetherMenuId] = useState(null);

  // 수정 모드 상태
  const [editingTodoId, setEditingTodoId] = useState(null);
  const [editingText, setEditingText] = useState('');

  // 드래그 앤 드롭 상태
  const [draggedTodoId, setDraggedTodoId] = useState(null);
  const [dragOverTodoId, setDragOverTodoId] = useState(null);

  // 모달 & 검색 & 토스트 상태
  const [copyModalTodo, setCopyModalTodo] = useState(null);
  const [customTargetDate, setCustomTargetDate] = useState(tomorrowStr);
  const [showFriendModal, setShowFriendModal] = useState(false);
  const [friendSearchQuery, setFriendSearchQuery] = useState('');
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // 설정 모달 (내 프로필 + 친구 초대 링크 복사 + 로그아웃) 상태
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [profileTab, setProfileTab] = useState('followers'); // 'followers' | 'following'
  const [editNicknameInput, setEditNicknameInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // 오늘의 한 곡 검색 모달 상태
  const [showSongModal, setShowSongModal] = useState(false);
  const [songQuery, setSongQuery] = useState('');
  const [songResults, setSongResults] = useState([]);
  const [searchingSongs, setSearchingSongs] = useState(false);
  const [savingSong, setSavingSong] = useState(false);

  // 디데이 설정/수정 모달 상태
  const [showDDayModal, setShowDDayModal] = useState(false);
  const [ddayTitleInput, setDdayTitleInput] = useState('');
  const [ddayDateInput, setDdayDateInput] = useState(todayStr);
  const [savingDDay, setSavingDDay] = useState(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 2400);
  };

  // 초대 상태 정리 헬퍼 (URL 쿼리 및 localStorage 비우기)
  const clearPendingInvite = () => {
    setPendingInviteCode('');
    try {
      localStorage.removeItem(INVITE_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({}, '', cleanUrl);
    }
  };

  // 팔로우 데이터 새로고침 헬퍼
  const refreshFollows = async (userId) => {
    const [{ data: outData }, { data: inData }] = await Promise.all([
      supabase
        .from('follows')
        .select('following_id, status, is_read')
        .eq('follower_id', userId),
      supabase
        .from('follows')
        .select('follower_id, status, created_at')
        .eq('following_id', userId)
        .order('created_at', { ascending: false }),
    ]);

    if (outData) setOutgoingFollows(outData);
    if (inData) setIncomingFollows(inData);
  };

  // 친구 할 일 반응/알림 데이터 새로고침 헬퍼
  const refreshInteractions = async (userId) => {
    const [{ data: sentData }, { data: recvData }] = await Promise.all([
      supabase
        .from('todo_interactions')
        .select('*')
        .eq('sender_id', userId)
        .eq('type', 'reaction'),
      supabase
        .from('todo_interactions')
        .select('*')
        .eq('receiver_id', userId)
        .eq('is_read', false)
        .order('created_at', { ascending: false }),
    ]);

    if (sentData) setSentReactions(sentData);
    if (recvData) setReceivedInteractions(recvData);
  };

  // 1. 초기 세션 확인 및 로그인 상태 구독
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  // 2. 로그인 시 프로필, 투두, 하루 한 곡, 디데이, 팔로우, 인터랙션 데이터 불러오기 + 실시간 구독
  useEffect(() => {
    if (!session?.user) {
      setMyProfile(null);
      setTodos([]);
      setDailySongs([]);
      setMyDDay(null);
      setOutgoingFollows([]);
      setIncomingFollows([]);
      setSentReactions([]);
      setReceivedInteractions([]);
      return;
    }

    const userId = session.user.id;

    const fetchAllData = async () => {
      setDataLoading(true);
      try {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: true });

        if (profilesData) {
          setAllProfiles(profilesData);
          const me = profilesData.find((p) => p.id === userId);
          setMyProfile(me || null);
        }

        await Promise.all([
          refreshFollows(userId),
          refreshInteractions(userId),
        ]);

        const [{ data: todosData }, { data: songsData }, { data: ddayData }] =
          await Promise.all([
            supabase
              .from('todos')
              .select('*')
              .order('position', { ascending: true })
              .order('created_at', { ascending: true }),
            supabase.from('daily_songs').select('*'),
            supabase
              .from('d_days')
              .select('*')
              .eq('user_id', userId)
              .maybeSingle(),
          ]);

        if (todosData) setTodos(sortTodos(todosData));
        if (songsData) setDailySongs(songsData);
        setMyDDay(ddayData || null);
      } finally {
        setDataLoading(false);
      }
    };

    fetchAllData();

    const todosChannel = supabase
      .channel('realtime-todos')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'todos' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setTodos((prev) =>
              prev.some((t) => t.id === payload.new.id)
                ? prev
                : sortTodos([...prev, payload.new])
            );
          } else if (payload.eventType === 'UPDATE') {
            setTodos((prev) =>
              sortTodos(prev.map((t) => (t.id === payload.new.id ? payload.new : t)))
            );
          } else if (payload.eventType === 'DELETE') {
            setTodos((prev) => prev.filter((t) => t.id !== payload.old.id));
          }
        }
      )
      .subscribe();

    const songsChannel = supabase
      .channel('realtime-daily-songs')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_songs' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setDailySongs((prev) =>
              prev.some((s) => s.id === payload.new.id)
                ? prev
                : [...prev, payload.new]
            );
          } else if (payload.eventType === 'UPDATE') {
            setDailySongs((prev) =>
              prev.map((s) => (s.id === payload.new.id ? payload.new : s))
            );
          } else if (payload.eventType === 'DELETE') {
            setDailySongs((prev) => prev.filter((s) => s.id !== payload.old.id));
          }
        }
      )
      .subscribe();

    const followsChannel = supabase
      .channel('realtime-follows')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'follows' },
        () => {
          refreshFollows(userId);
        }
      )
      .subscribe();

    const interactionsChannel = supabase
      .channel('realtime-todo-interactions')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'todo_interactions' },
        () => {
          refreshInteractions(userId);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(todosChannel);
      supabase.removeChannel(songsChannel);
      supabase.removeChannel(followsChannel);
      supabase.removeChannel(interactionsChannel);
    };
  }, [session]);

  // iTunes Search API 곡 검색
  useEffect(() => {
    if (!showSongModal) return;
    const trimmed = songQuery.trim();
    if (!trimmed) {
      setSongResults([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingSongs(true);
      try {
        const results = await searchItunesSongs(trimmed);
        if (!cancelled) setSongResults(results);
      } catch {
        if (!cancelled) setSongResults([]);
      } finally {
        if (!cancelled) setSearchingSongs(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [songQuery, showSongModal]);

  // 회원가입 / 로그인 처리
  const handleAuth = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setAuthSubmitting(true);

    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password: password.trim(),
          options: {
            data: {
              name: nickname.trim() || email.split('@')[0],
            },
          },
        });
        if (error) throw error;
        showToast('회원가입 완료! 환영합니다.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password.trim(),
        });
        if (error) throw error;
        showToast('로그인되었습니다.');
      }
    } catch (err) {
      alert(err.message || '인증 중 오류가 발생했습니다.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setShowSettingsModal(false);
    await supabase.auth.signOut();
    showToast('로그아웃되었습니다.');
  };

  // 설정 모달 열기 & 저장
  const openSettingsModal = (initialTab = 'followers') => {
    if (!myProfile) return;
    setEditNicknameInput(myProfile.name || '');
    setProfileTab(initialTab);
    setCopiedInvite(false);
    if (session?.user?.id) refreshFollows(session.user.id);
    setShowSettingsModal(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const trimmedName = editNicknameInput.trim();
    if (!trimmedName || !myProfile) return;

    setSavingProfile(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ name: trimmedName })
        .eq('id', myProfile.id);

      if (error) throw error;

      setMyProfile((prev) => ({ ...prev, name: trimmedName }));
      setAllProfiles((prev) =>
        prev.map((p) => (p.id === myProfile.id ? { ...p, name: trimmedName } : p))
      );
      showToast('닉네임이 변경되었어요.');
    } catch (err) {
      showToast('닉네임 변경에 실패했어요: ' + (err.message || '권한 확인 필요'));
    } finally {
      setSavingProfile(false);
    }
  };

  // 내 고유 초대 링크 생성 및 복사
  const myInviteUrl = useMemo(() => {
    if (!myProfile) return '';
    const origin =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    const inviteSlug =
      (myProfile.handle || '').replace(/^@+/, '') || myProfile.id;
    return `${origin}?invite=${encodeURIComponent(inviteSlug)}`;
  }, [myProfile]);

  const handleCopyInviteLink = async () => {
    if (!myInviteUrl) return;
    try {
      await navigator.clipboard.writeText(myInviteUrl);
      setCopiedInvite(true);
      showToast('초대 링크가 복사되었어요!');
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      showToast('링크 복사에 실패했어요. 직접 복사해 주세요.');
    }
  };

  // 초대 링크에서 초대한 사용자 프로필 찾기
  const inviterProfile = useMemo(() => {
    if (!pendingInviteCode || allProfiles.length === 0) return null;
    const normalized = pendingInviteCode.replace(/^@+/, '').toLowerCase();
    return (
      allProfiles.find((p) => {
        const cleanHandle = (p.handle || '').replace(/^@+/, '').toLowerCase();
        return cleanHandle === normalized || p.id.toLowerCase() === normalized;
      }) || null
    );
  }, [pendingInviteCode, allProfiles]);

  // 초대 수락 -> 보낸 사람에게 팔로우 신청 전송
  const handleAcceptInvite = async () => {
    if (!session?.user?.id || !inviterProfile) return;
    const myId = session.user.id;

    if (inviterProfile.id === myId) {
      clearPendingInvite();
      showToast('본인의 초대 링크입니다.');
      return;
    }

    const existing = outgoingFollows.find(
      (f) => f.following_id === inviterProfile.id
    );
    if (existing) {
      clearPendingInvite();
      showToast(
        existing.status === 'accepted'
          ? `${inviterProfile.name}님과 이미 팔로우 중이에요.`
          : `${inviterProfile.name}님에게 이미 팔로우 신청을 보냈어요.`
      );
      return;
    }

    setAcceptingInvite(true);
    try {
      const { error } = await supabase.from('follows').insert({
        follower_id: myId,
        following_id: inviterProfile.id,
        status: 'pending',
        is_read: false,
      });

      if (error) throw error;

      await refreshFollows(myId);
      clearPendingInvite();
      showToast(`${inviterProfile.name}님에게 팔로우 신청을 보냈어요!`);
    } catch (err) {
      showToast('팔로우 신청에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setAcceptingInvite(false);
    }
  };

  // 디데이 모달 열기 / 저장 / 삭제
  const openDDayModal = () => {
    if (myDDay) {
      setDdayTitleInput(myDDay.title);
      setDdayDateInput(myDDay.target_date);
    } else {
      setDdayTitleInput('');
      setDdayDateInput(selectedDate || todayStr);
    }
    setShowDDayModal(true);
  };

  const handleSaveDDay = async (e) => {
    e.preventDefault();
    const trimmedTitle = ddayTitleInput.trim();
    if (!trimmedTitle || !ddayDateInput || !myUserId) return;

    setSavingDDay(true);
    try {
      const { data, error } = await supabase
        .from('d_days')
        .upsert(
          {
            user_id: myUserId,
            title: trimmedTitle,
            target_date: ddayDateInput,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        )
        .select()
        .single();

      if (error) throw error;

      if (data) setMyDDay(data);
      setShowDDayModal(false);
      showToast('디데이가 저장되었어요.');
    } catch (err) {
      showToast('디데이 저장에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setSavingDDay(false);
    }
  };

  const handleDeleteDDay = async () => {
    if (!myUserId) return;
    setMyDDay(null);
    setShowDDayModal(false);

    const { error } = await supabase
      .from('d_days')
      .delete()
      .eq('user_id', myUserId);

    if (!error) showToast('디데이를 삭제했어요.');
  };

  const myUserId = session?.user?.id;

  // 친구 미완료 할 일에 '알림 보내기(찌르기)' 전송
  const handleSendRemind = async (todo, receiver) => {
    if (!myUserId) return;
    setOpenTogetherMenuId(null);

    const { error } = await supabase.from('todo_interactions').insert({
      todo_id: todo.id,
      sender_id: myUserId,
      receiver_id: receiver.id,
      todo_title: todo.title,
      type: 'remind',
      emoji: null,
      is_read: false,
    });

    if (error) {
      showToast('알림 전송에 실패했어요: ' + error.message);
    } else {
      showToast(`${receiver.name}님에게 알림을 보냈어요.`);
    }
  };

  // 친구 완료 할 일에 '반응(이모지) 보내기 / 수정'
  const handleSendOrUpdateReaction = async (todo, receiver, emoji) => {
    if (!myUserId || !emoji) return;
    setOpenTogetherMenuId(null);

    const existing = sentReactions.find((r) => r.todo_id === todo.id);

    if (existing) {
      setSentReactions((prev) =>
        prev.map((r) => (r.id === existing.id ? { ...r, emoji } : r))
      );

      const { error } = await supabase
        .from('todo_interactions')
        .update({
          emoji,
          todo_title: todo.title,
          is_read: false,
          created_at: new Date().toISOString(),
        })
        .eq('id', existing.id);

      if (error) {
        showToast('반응 수정에 실패했어요.');
        refreshInteractions(myUserId);
      } else {
        showToast(`${receiver.name}님에게 ${emoji} 반응을 보냈어요.`);
      }
    } else {
      const tempId = `temp-${Date.now()}`;
      setSentReactions((prev) => [
        ...prev,
        {
          id: tempId,
          todo_id: todo.id,
          sender_id: myUserId,
          receiver_id: receiver.id,
          todo_title: todo.title,
          type: 'reaction',
          emoji,
        },
      ]);

      const { data, error } = await supabase
        .from('todo_interactions')
        .insert({
          todo_id: todo.id,
          sender_id: myUserId,
          receiver_id: receiver.id,
          todo_title: todo.title,
          type: 'reaction',
          emoji,
          is_read: false,
        })
        .select()
        .single();

      if (error) {
        showToast('반응 전송에 실패했어요: ' + error.message);
        refreshInteractions(myUserId);
      } else if (data) {
        setSentReactions((prev) =>
          prev.map((r) => (r.id === tempId ? data : r))
        );
        showToast(`${receiver.name}님에게 ${emoji} 반응을 보냈어요.`);
      }
    }
  };

  // 보낸 이모지 반응 삭제
  const handleDeleteReaction = async (reaction) => {
    if (!reaction) return;
    setOpenTogetherMenuId(null);

    setSentReactions((prev) => prev.filter((r) => r.id !== reaction.id));

    const { error } = await supabase
      .from('todo_interactions')
      .delete()
      .eq('id', reaction.id);

    if (error) {
      showToast('반응 삭제에 실패했어요.');
      if (myUserId) refreshInteractions(myUserId);
    } else {
      showToast('반응을 삭제했어요.');
    }
  };

  // 받은 할 일 반응/알림 1건 읽음(확인) 처리
  const handleDismissInteraction = async (interactionId) => {
    setReceivedInteractions((prev) =>
      prev.filter((item) => item.id !== interactionId)
    );

    await supabase
      .from('todo_interactions')
      .update({ is_read: true })
      .eq('id', interactionId);
  };

  // 선택된 날짜의 내 오늘의 한 곡
  const mySongForDate = useMemo(
    () =>
      dailySongs.find(
        (s) => s.user_id === myUserId && s.date === selectedDate
      ) || null,
    [dailySongs, myUserId, selectedDate]
  );

  // 오늘의 한 곡 저장 / 변경
  const handleSelectSong = async (track) => {
    if (!myUserId || savingSong) return;
    setSavingSong(true);

    try {
      const { data, error } = await supabase
        .from('daily_songs')
        .upsert(
          {
            user_id: myUserId,
            date: selectedDate,
            track_name: track.trackName,
            artist_name: track.artistName,
          },
          { onConflict: 'user_id,date' }
        )
        .select()
        .single();

      if (error) throw error;

      if (data) {
        setDailySongs((prev) => {
          const exists = prev.some((s) => s.id === data.id);
          return exists
            ? prev.map((s) => (s.id === data.id ? data : s))
            : [...prev, data];
        });
      }

      setShowSongModal(false);
      setSongQuery('');
      setSongResults([]);
      showToast('오늘의 한 곡이 등록되었어요.');
    } catch (err) {
      showToast('곡 저장에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setSavingSong(false);
    }
  };

  // 오늘의 한 곡 삭제
  const handleDeleteSong = async (songId) => {
    setDailySongs((prev) => prev.filter((s) => s.id !== songId));
    setShowSongModal(false);

    const { error } = await supabase
      .from('daily_songs')
      .delete()
      .eq('id', songId);

    if (!error) showToast('등록된 곡을 삭제했어요.');
  };

  // 승인 완료('accepted')된 팔로잉 ID 목록
  const acceptedFollowingIds = useMemo(
    () =>
      outgoingFollows
        .filter((f) => f.status === 'accepted')
        .map((f) => f.following_id),
    [outgoingFollows]
  );

  // 승인 완료('accepted')된 팔로워 ID 목록
  const acceptedFollowerIds = useMemo(
    () =>
      incomingFollows
        .filter((f) => f.status === 'accepted')
        .map((f) => f.follower_id),
    [incomingFollows]
  );

  // 나에게 들어온 대기 중('pending') 팔로우 신청 목록
  const pendingIncomingRequests = useMemo(
    () => incomingFollows.filter((f) => f.status === 'pending'),
    [incomingFollows]
  );

  // 설정 모달용 팔로워 / 팔로잉 유저 프로필 객체 목록
  const followerProfiles = useMemo(
    () => allProfiles.filter((p) => acceptedFollowerIds.includes(p.id)),
    [allProfiles, acceptedFollowerIds]
  );

  const followingProfiles = useMemo(
    () => allProfiles.filter((p) => acceptedFollowingIds.includes(p.id)),
    [allProfiles, acceptedFollowingIds]
  );

  // 내가 보낸 요청 중 상대방이 '수락(accepted)'했지만 아직 내가 확인(is_read)하지 않은 알림 목록
  const unreadAcceptedFollows = useMemo(
    () =>
      outgoingFollows.filter(
        (f) => f.status === 'accepted' && f.is_read === false
      ),
    [outgoingFollows]
  );

  // 전체 읽지 않은 알림 총 개수
  const totalUnreadNotifications =
    pendingIncomingRequests.length +
    unreadAcceptedFollows.length +
    receivedInteractions.length;

  // 선택된 날짜의 내 할 일
  const myTodosForDate = useMemo(
    () =>
      sortTodos(
        todos.filter((t) => t.user_id === myUserId && t.date === selectedDate)
      ),
    [todos, myUserId, selectedDate]
  );

  // 월간 달성률 계산
  const monthlyCompletion = useMemo(() => {
    if (!myUserId) return null;

    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const startDate = `${monthPrefix}-01`;
    const lastDayNum = new Date(year, month + 1, 0).getDate();
    const monthEndDate = `${monthPrefix}-${String(lastDayNum).padStart(2, '0')}`;

    if (startDate > todayStr) return null;

    const endDate = monthEndDate < todayStr ? monthEndDate : todayStr;

    const targetTodos = todos.filter(
      (t) =>
        t.user_id === myUserId &&
        t.date >= startDate &&
        t.date <= endDate
    );

    if (targetTodos.length === 0) return null;

    const doneCount = targetTodos.filter((t) => t.is_done).length;
    const rate = Math.round((doneCount / targetTodos.length) * 100);

    return {
      rate,
      doneCount,
      totalCount: targetTodos.length,
    };
  }, [todos, myUserId, currentMonth, todayStr]);

  // 할 일 추가
  const handleAddTodo = async (e) => {
    e.preventDefault();
    if (!newTodoText.trim() || !session?.user) return;
    const title = newTodoText.trim();
    setNewTodoText('');

    const maxPos =
      myTodosForDate.length > 0
        ? Math.max(...myTodosForDate.map((t) => t.position ?? 0)) + 1
        : 0;

    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: session.user.id,
        date: selectedDate,
        title,
        is_done: false,
        is_private: false,
        position: maxPos,
      })
      .select()
      .single();

    if (error) {
      showToast('저장에 실패했어요: ' + error.message);
      return;
    }

    if (data) {
      setTodos((prev) =>
        prev.some((t) => t.id === data.id) ? prev : sortTodos([...prev, data])
      );
    }
  };

  // 나만 보기(비공개) 토글
  const togglePrivate = async (todo) => {
    const nextPrivate = !todo.is_private;
    setOpenMenuId(null);

    setTodos((prev) =>
      prev.map((item) =>
        item.id === todo.id ? { ...item, is_private: nextPrivate } : item
      )
    );

    const { error } = await supabase
      .from('todos')
      .update({ is_private: nextPrivate })
      .eq('id', todo.id);

    if (error) {
      setTodos((prev) =>
        prev.map((item) =>
          item.id === todo.id ? { ...item, is_private: todo.is_private } : item
        )
      );
      showToast('설정 변경에 실패했어요: ' + error.message);
    } else {
      showToast(
        nextPrivate
          ? '나만 보기로 설정했어요. 함께 보기에 표시되지 않아요.'
          : '나만 보기를 해제했어요.'
      );
    }
  };

  // 드래그 앤 드롭 순서 변경 처리
  const handleDragStart = (e, todoId) => {
    setDraggedTodoId(todoId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, targetTodoId) => {
    e.preventDefault();
    if (draggedTodoId && draggedTodoId !== targetTodoId) {
      setDragOverTodoId(targetTodoId);
    }
  };

  const handleDrop = async (e, targetTodoId) => {
    e.preventDefault();
    setDragOverTodoId(null);

    if (!draggedTodoId || draggedTodoId === targetTodoId) {
      setDraggedTodoId(null);
      return;
    }

    const currentList = [...myTodosForDate];
    const fromIndex = currentList.findIndex((t) => t.id === draggedTodoId);
    const toIndex = currentList.findIndex((t) => t.id === targetTodoId);

    if (fromIndex === -1 || toIndex === -1) {
      setDraggedTodoId(null);
      return;
    }

    const [movedItem] = currentList.splice(fromIndex, 1);
    currentList.splice(toIndex, 0, movedItem);

    const updatedItems = currentList.map((item, idx) => ({
      ...item,
      position: idx,
    }));

    setTodos((prev) => {
      const updatedMap = new Map(updatedItems.map((item) => [item.id, item]));
      return sortTodos(prev.map((t) => updatedMap.get(t.id) || t));
    });
    setDraggedTodoId(null);

    await Promise.all(
      updatedItems.map((item) =>
        supabase
          .from('todos')
          .update({ position: item.position })
          .eq('id', item.id)
      )
    );
  };

  // 완료 체크 토글
  const toggleTodo = async (todo) => {
    const nextDone = !todo.is_done;
    setTodos((prev) =>
      prev.map((item) => (item.id === todo.id ? { ...item, is_done: nextDone } : item))
    );

    const { error } = await supabase
      .from('todos')
      .update({ is_done: nextDone })
      .eq('id', todo.id);

    if (error) {
      showToast('상태 변경에 실패했어요.');
    }
  };

  // 수정 시작
  const startEditing = (todo) => {
    setEditingTodoId(todo.id);
    setEditingText(todo.title);
    setOpenMenuId(null);
  };

  // 수정 저장
  const saveEdit = async (id) => {
    const trimmed = editingText.trim();
    if (!trimmed) {
      setEditingTodoId(null);
      return;
    }

    setTodos((prev) =>
      prev.map((todo) => (todo.id === id ? { ...todo, title: trimmed } : todo))
    );
    setEditingTodoId(null);

    const { error } = await supabase
      .from('todos')
      .update({ title: trimmed })
      .eq('id', id);

    if (!error) showToast('할 일을 수정했어요.');
  };

  const cancelEdit = () => {
    setEditingTodoId(null);
    setEditingText('');
  };

  // 삭제
  const deleteTodo = async (id) => {
    setTodos((prev) => prev.filter((t) => t.id !== id));
    setOpenMenuId(null);

    const { error } = await supabase.from('todos').delete().eq('id', id);
    if (!error) showToast('할 일을 삭제했어요.');
  };

  // 1. 내일 또 하기 (복제)
  const repeatTomorrow = async (todo) => {
    const nextDay = addDays(todo.date, 1);
    setOpenMenuId(null);

    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: session.user.id,
        date: nextDay,
        title: todo.title,
        is_done: false,
        is_private: Boolean(todo.is_private),
        position: 999,
      })
      .select()
      .single();

    if (!error && data) {
      setTodos((prev) =>
        prev.some((t) => t.id === data.id) ? prev : sortTodos([...prev, data])
      );
      showToast(`${formatKoreanDate(nextDay)}에 할 일을 복제했어요.`);
    }
  };

  // 2. 다른 날 또 하기
  const openCopyToOtherDay = (todo) => {
    setCopyModalTodo(todo);
    setCustomTargetDate(addDays(todo.date, 1));
    setOpenMenuId(null);
  };

  const confirmCopyToOtherDay = async () => {
    if (!copyModalTodo || !customTargetDate) return;
    const targetDate = customTargetDate;
    const title = copyModalTodo.title;
    const isPrivate = Boolean(copyModalTodo.is_private);
    setCopyModalTodo(null);

    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: session.user.id,
        date: targetDate,
        title,
        is_done: false,
        is_private: isPrivate,
        position: 999,
      })
      .select()
      .single();

    if (!error && data) {
      setTodos((prev) =>
        prev.some((t) => t.id === data.id) ? prev : sortTodos([...prev, data])
      );
      showToast(`${formatKoreanDate(targetDate)}에 할 일을 추가했어요.`);
    }
  };

  // 3. 내일로 미루기 (이동)
  const postponeToTomorrow = async (todo) => {
    const nextDay = addDays(todo.date, 1);
    setOpenMenuId(null);

    setTodos((prev) =>
      prev.map((item) =>
        item.id === todo.id ? { ...item, date: nextDay, is_done: false } : item
      )
    );

    const { error } = await supabase
      .from('todos')
      .update({ date: nextDay, is_done: false })
      .eq('id', todo.id);

    if (!error) showToast(`${formatKoreanDate(nextDay)}로 미뤘어요.`);
  };

  // 친구 팔로우 요청 / 요청 취소 / 언팔로우 토글
  const handleFollowAction = async (targetUserId) => {
    const myId = session.user.id;
    const existing = outgoingFollows.find((f) => f.following_id === targetUserId);

    if (existing) {
      setOutgoingFollows((prev) =>
        prev.filter((f) => f.following_id !== targetUserId)
      );
      await supabase
        .from('follows')
        .delete()
        .eq('follower_id', myId)
        .eq('following_id', targetUserId);
      showToast(
        existing.status === 'pending'
          ? '팔로우 요청을 취소했어요.'
          : '팔로우를 취소했어요.'
      );
    } else {
      setOutgoingFollows((prev) => [
        ...prev,
        { following_id: targetUserId, status: 'pending', is_read: false },
      ]);
      const { error } = await supabase.from('follows').insert({
        follower_id: myId,
        following_id: targetUserId,
        status: 'pending',
        is_read: false,
      });
      if (error) {
        showToast('요청 전송에 실패했어요.');
        refreshFollows(myId);
      } else {
        showToast('팔로우 요청을 보냈어요. 상대방이 수락하면 볼 수 있어요.');
      }
    }
  };

  // 나에게 온 팔로우 요청 수락 / 거절 처리
  const handleRespondFollowRequest = async (followerId, accept) => {
    const myId = session.user.id;

    if (accept) {
      setIncomingFollows((prev) =>
        prev.map((r) =>
          r.follower_id === followerId ? { ...r, status: 'accepted' } : r
        )
      );
      const { error } = await supabase
        .from('follows')
        .update({ status: 'accepted', is_read: false })
        .eq('follower_id', followerId)
        .eq('following_id', myId);

      if (error) {
        showToast('수락 처리에 실패했어요: ' + error.message);
        refreshFollows(myId);
      } else {
        showToast('팔로우 요청을 수락했어요!');
      }
    } else {
      setIncomingFollows((prev) =>
        prev.filter((r) => r.follower_id !== followerId)
      );
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('following_id', myId);

      if (error) {
        showToast('거절 처리에 실패했어요.');
        refreshFollows(myId);
      } else {
        showToast('팔로우 요청을 거절했어요.');
      }
    }
  };

  // '수락됨' 알림 1건 읽음(확인) 처리
  const handleDismissAcceptedNotification = async (followingId) => {
    const myId = session.user.id;
    setOutgoingFollows((prev) =>
      prev.map((f) =>
        f.following_id === followingId ? { ...f, is_read: true } : f
      )
    );

    await supabase
      .from('follows')
      .update({ is_read: true })
      .eq('follower_id', myId)
      .eq('following_id', followingId);
  };

  // 읽지 않은 알림 전체 읽음 처리
  const handleDismissAllNotifications = async () => {
    const myId = session.user.id;

    setOutgoingFollows((prev) =>
      prev.map((f) => (f.status === 'accepted' ? { ...f, is_read: true } : f))
    );
    setReceivedInteractions([]);

    await Promise.all([
      supabase
        .from('follows')
        .update({ is_read: true })
        .eq('follower_id', myId)
        .eq('status', 'accepted')
        .eq('is_read', false),
      supabase
        .from('todo_interactions')
        .update({ is_read: true })
        .eq('receiver_id', myId)
        .eq('is_read', false),
    ]);
  };

  // 캘린더 날짜 계산
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const days = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      days.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      days.push(formatDateKey(new Date(year, month, d)));
    }
    return days;
  }, [currentMonth]);

  // 함께 보기 피드 데이터
  const togetherFeed = useMemo(() => {
    if (!myProfile) return [];
    const followedFriends = allProfiles.filter((p) =>
      acceptedFollowingIds.includes(p.id)
    );

    const activeFriends = followedFriends.filter((friend) => {
      const hasPublicTodos = todos.some(
        (t) => t.user_id === friend.id && t.date === selectedDate && !t.is_private
      );
      const hasSong = dailySongs.some(
        (s) => s.user_id === friend.id && s.date === selectedDate
      );
      return hasPublicTodos || hasSong;
    });

    const activeUsers = [myProfile, ...activeFriends];

    return activeUsers.map((user) => ({
      user,
      song:
        dailySongs.find(
          (s) => s.user_id === user.id && s.date === selectedDate
        ) || null,
      items: sortTodos(
        todos.filter(
          (t) =>
            t.user_id === user.id &&
            t.date === selectedDate &&
            !t.is_private
        )
      ),
    }));
  }, [
    myProfile,
    allProfiles,
    acceptedFollowingIds,
    dailySongs,
    todos,
    selectedDate,
  ]);

  // '@'만 입력했는지 여부 체크용 정제 키워드
  const cleanedSearchKeyword = useMemo(
    () => friendSearchQuery.trim().replace(/^@+/, '').toLowerCase(),
    [friendSearchQuery]
  );

  // 친구 검색 필터링
  const searchableUsers = useMemo(() => {
    if (!cleanedSearchKeyword) return [];
    const isHandleOnlySearch = friendSearchQuery.trim().startsWith('@');

    return allProfiles
      .filter((p) => p.id !== myUserId)
      .filter((p) => {
        const cleanHandle = (p.handle || '').replace(/^@+/, '').toLowerCase();
        const cleanName = (p.name || '').toLowerCase();

        if (isHandleOnlySearch) {
          return cleanHandle.startsWith(cleanedSearchKeyword);
        }
        return (
          cleanName.startsWith(cleanedSearchKeyword) ||
          cleanHandle.startsWith(cleanedSearchKeyword)
        );
      });
  }, [allProfiles, myUserId, friendSearchQuery, cleanedSearchKeyword]);

  // 나에게 요청 보낸 사람들의 프로필 매칭
  const incomingRequestProfiles = useMemo(() => {
    return pendingIncomingRequests.map((req) => {
      const profile = allProfiles.find((p) => p.id === req.follower_id);
      return {
        ...req,
        profile: profile || {
          id: req.follower_id,
          name: '알 수 없는 사용자',
          handle: '@unknown',
        },
      };
    });
  }, [pendingIncomingRequests, allProfiles]);

  // 내 요청을 수락한 사람들의 프로필 매칭
  const acceptedNotificationProfiles = useMemo(() => {
    return unreadAcceptedFollows.map((item) => {
      const profile = allProfiles.find((p) => p.id === item.following_id);
      return {
        ...item,
        profile: profile || {
          id: item.following_id,
          name: '알 수 없는 사용자',
          handle: '@unknown',
        },
      };
    });
  }, [unreadAcceptedFollows, allProfiles]);

  // 나에게 온 할 일 알림/반응의 보낸 사람 프로필 매칭
  const receivedInteractionProfiles = useMemo(() => {
    return receivedInteractions.map((item) => {
      const profile = allProfiles.find((p) => p.id === item.sender_id);
      return {
        ...item,
        senderProfile: profile || {
          id: item.sender_id,
          name: '알 수 없는 사용자',
          handle: '@unknown',
        },
      };
    });
  }, [receivedInteractions, allProfiles]);

  // 로딩 중 화면
  if (authLoading) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  // 비로그인 시 로그인 / 회원가입 화면 (초대 링크로 진입한 경우 안내 배지 표시 후 자동 복귀)
  if (!session) {
    return (
      <div className="min-h-screen bg-stone-100 text-zinc-900 flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border border-stone-200/80 p-7 space-y-6">
          <div className="space-y-1.5 text-center">
            <div className="inline-flex items-center gap-2 justify-center">
              <div className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
              <h1 className="text-xl font-bold tracking-tight whitespace-nowrap">
                mono todo
              </h1>
            </div>
            <p className="text-xs text-zinc-400">
              친구와 함께하는 가장 심플한 투두리스트
            </p>
          </div>

          {pendingInviteCode && (
            <div className="p-3 rounded-2xl bg-stone-100 border border-stone-200/70 text-center space-y-0.5">
              <p className="text-xs font-bold text-zinc-900">
                친구 초대 링크로 접속했어요
              </p>
              <p className="text-[11px] text-zinc-500">
                {isSignUp
                  ? '회원가입을 완료하면 초대 수락 화면으로 돌아갑니다.'
                  : '로그인하면 초대 수락 화면으로 돌아갑니다.'}
              </p>
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-3">
            {isSignUp && (
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">
                  닉네임
                </label>
                <input
                  type="text"
                  required
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="표시될 이름 (예: 유빈)"
                  className="w-full text-sm bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl px-3.5 py-2.5 outline-none transition"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                이메일
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@email.com"
                className="w-full text-sm bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl px-3.5 py-2.5 outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                비밀번호
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="6자 이상 입력"
                className="w-full text-sm bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl px-3.5 py-2.5 outline-none transition"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-sm font-semibold hover:bg-zinc-800 transition flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
            >
              {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSignUp ? '계정 만들기' : '로그인'}
            </button>
          </form>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => setIsSignUp(!isSignUp)}
              className="text-xs text-zinc-500 hover:text-zinc-900 font-medium transition"
            >
              {isSignUp
                ? '이미 계정이 있나요? 로그인하기'
                : '처음이신가요? 10초 만에 회원가입하기'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 로그인 상태에서 초대 링크(?invite=...)가 남아있을 때 보여줄 초대 수락 전용 화면
  if (pendingInviteCode) {
    const existingFollow = inviterProfile
      ? outgoingFollows.find((f) => f.following_id === inviterProfile.id)
      : null;
    const isSelfInvite = inviterProfile && inviterProfile.id === myUserId;

    return (
      <div className="min-h-screen bg-stone-100 text-zinc-900 flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border border-stone-200/80 p-7 space-y-6 text-center">
          <div className="inline-flex items-center gap-2 justify-center">
            <div className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
            <span className="text-base font-bold tracking-tight">mono todo</span>
          </div>

          {dataLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
            </div>
          ) : !inviterProfile ? (
            <div className="space-y-4 py-4">
              <p className="text-sm font-bold text-zinc-900">
                유효하지 않은 초대 링크예요
              </p>
              <p className="text-xs text-zinc-400">
                초대 링크가 만료되었거나 존재하지 않는 사용자입니다.
              </p>
              <button
                type="button"
                onClick={clearPendingInvite}
                className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition"
              >
                내 투두로 이동하기
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-3 pt-2">
                <div className="w-16 h-16 rounded-full bg-zinc-900 text-white text-2xl font-bold flex items-center justify-center mx-auto shadow-xs">
                  {inviterProfile.name?.[0] || 'U'}
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-zinc-900">
                    {inviterProfile.name}님이 친구로 초대했어요
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {inviterProfile.handle} · 함께 할 일을 공유하고 응원해 보세요
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                {isSelfInvite ? (
                  <button
                    type="button"
                    onClick={clearPendingInvite}
                    className="w-full py-3 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition"
                  >
                    본인의 초대 링크예요 · 홈으로 이동
                  </button>
                ) : existingFollow ? (
                  <button
                    type="button"
                    onClick={clearPendingInvite}
                    className="w-full py-3 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition"
                  >
                    {existingFollow.status === 'accepted'
                      ? '이미 친구로 연결되어 있어요 · 홈으로 이동'
                      : '이미 팔로우 신청을 보냈어요 · 홈으로 이동'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={acceptingInvite}
                    onClick={handleAcceptInvite}
                    className="w-full py-3 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {acceptingInvite && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    초대 수락하고 팔로우 신청하기
                  </button>
                )}

                <button
                  type="button"
                  onClick={clearPendingInvite}
                  className="w-full py-2 text-xs text-zinc-400 hover:text-zinc-700 font-medium transition"
                >
                  다음에 하기
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // 로그인 후 메인 투두 앱 화면
  return (
    <div
      className="min-h-screen bg-stone-100 text-zinc-900 flex justify-center py-0 sm:py-6 px-0 sm:px-4 font-sans"
      onClick={() => {
        setOpenMenuId(null);
        setOpenTogetherMenuId(null);
      }}
    >
      <div className="w-full max-w-md bg-white sm:rounded-3xl sm:shadow-xl sm:border sm:border-stone-200/80 flex flex-col min-h-screen sm:min-h-[820px] relative overflow-hidden">
        
        {/* 상단 헤더 & 뷰 모드 스위처 */}
        <header className="px-5 pt-6 pb-3 bg-white sticky top-0 z-20 border-b border-stone-100">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-2.5 h-2.5 rounded-full bg-zinc-900 shrink-0" />
              <h1 className="text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap">
                mono todo
              </h1>
              {myProfile && (
                <button
                  type="button"
                  onClick={() => openSettingsModal('followers')}
                  title="설정 및 내 프로필"
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-600 hover:text-zinc-900 bg-stone-100/80 hover:bg-stone-200/70 px-2.5 py-0.5 rounded-full font-semibold truncate ml-1 transition"
                >
                  <span className="truncate">{myProfile.name}</span>
                </button>
              )}

              {/* 상단 디데이 배지 */}
              {myDDay ? (
                <button
                  type="button"
                  onClick={openDDayModal}
                  title={`${myDDay.title} (${myDDay.target_date})`}
                  className="inline-flex items-center text-[11px] text-zinc-600 hover:text-zinc-900 bg-stone-100/80 hover:bg-stone-200/70 px-2.5 py-0.5 rounded-full font-semibold shrink-0 whitespace-nowrap transition"
                >
                  {getDDayLabel(myDDay.target_date, todayStr)}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openDDayModal}
                  title="디데이 추가"
                  aria-label="디데이 추가"
                  className="inline-flex items-center justify-center px-2 py-0.5 rounded-full border border-dashed border-stone-300 hover:border-zinc-400 text-zinc-400 hover:text-zinc-700 transition shrink-0"
                >
                  <CalendarIcon className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {viewMode === 'together' && (
                <button
                  onClick={() => {
                    setFriendSearchQuery('');
                    setShowFriendModal(true);
                  }}
                  title="친구 찾기"
                  aria-label="친구 찾기"
                  className="p-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 transition shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              )}

              {/* 알림창 버튼 */}
              <button
                onClick={() => {
                  if (myUserId) {
                    refreshFollows(myUserId);
                    refreshInteractions(myUserId);
                  }
                  setShowNotificationModal(true);
                }}
                title="알림"
                aria-label="알림"
                className="relative p-2 rounded-full text-zinc-500 hover:text-zinc-900 hover:bg-stone-100 transition shrink-0"
              >
                <Bell className="w-4 h-4" />
                {totalUnreadNotifications > 0 && (
                  <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                    {totalUnreadNotifications}
                  </span>
                )}
              </button>

              {/* 설정 버튼 (기존 로그아웃 버튼 위치) */}
              <button
                onClick={() => openSettingsModal('followers')}
                title="설정"
                aria-label="설정"
                className="p-2 rounded-full text-zinc-500 hover:text-zinc-900 hover:bg-stone-100 transition shrink-0"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 내 일정 vs 함께 보기 전환 탭 */}
          <div className="grid grid-cols-2 p-1 bg-stone-100 rounded-xl">
            <button
              onClick={() => setViewMode('mine')}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
                viewMode === 'mine'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              내 일정
            </button>
            <button
              onClick={() => setViewMode('together')}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
                viewMode === 'together'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              함께 보기 ({togetherFeed.length})
            </button>
          </div>
        </header>

        {/* 미니멀 캘린더 영역 */}
        <section className="px-5 pt-4 pb-3 border-b border-stone-100 bg-stone-50/40">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-zinc-800">
                {currentMonth.getFullYear()}년 {currentMonth.getMonth() + 1}월
              </span>
              {monthlyCompletion && (
                <span
                  title={`1일~오늘 기준 ${monthlyCompletion.doneCount}/${monthlyCompletion.totalCount} 완료`}
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    monthlyCompletion.rate === 0
                      ? 'bg-rose-50 text-rose-600'
                      : monthlyCompletion.rate === 100
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  {monthlyCompletion.rate}%
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  const now = new Date();
                  setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(todayStr);
                }}
                className="text-[11px] font-medium px-2 py-1 rounded-md text-zinc-500 hover:bg-stone-200/70 transition mr-1"
              >
                오늘
              </button>
              <button
                onClick={() =>
                  setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))
                }
                className="p-1 rounded-lg hover:bg-stone-200/70 text-zinc-600"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() =>
                  setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))
                }
                className="p-1 rounded-lg hover:bg-stone-200/70 text-zinc-600"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 text-center mb-1.5">
            {['일', '월', '화', '수', '목', '금', '토'].map((day, idx) => (
              <span
                key={day}
                className={`text-[11px] font-medium ${
                  idx === 0 ? 'text-rose-400' : idx === 6 ? 'text-blue-400' : 'text-zinc-400'
                }`}
              >
                {day}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1 text-center">
            {calendarDays.map((dateStr, idx) => {
              if (!dateStr) return <div key={`empty-${idx}`} className="h-10" />;

              const dayNum = Number(dateStr.split('-')[2]);
              const isSelected = dateStr === selectedDate;
              const isToday = dateStr === todayStr;

              const dayTodos = todos.filter((t) => t.user_id === myUserId && t.date === dateStr);
              const totalCount = dayTodos.length;
              const doneCount = dayTodos.filter((t) => t.is_done).length;
              const allDone = totalCount > 0 && doneCount === totalCount;

              return (
                <button
                  key={dateStr}
                  onClick={() => setSelectedDate(dateStr)}
                  className="flex flex-col items-center justify-center h-10 relative group"
                >
                  <span
                    className={`w-7 h-7 flex items-center justify-center rounded-full text-xs font-medium transition-all ${
                      isSelected
                        ? 'bg-zinc-900 text-white font-bold shadow-xs'
                        : isToday
                        ? 'bg-stone-200 text-zinc-900 font-bold'
                        : 'text-zinc-700 group-hover:bg-stone-200/60'
                    }`}
                  >
                    {dayNum}
                  </span>

                  <div className="h-1.5 flex items-center justify-center mt-0.5">
                    {totalCount > 0 && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          allDone ? 'bg-emerald-500' : 'bg-zinc-400'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 메인 콘텐츠 영역 */}
        <main className="flex-1 px-5 py-5 overflow-y-auto space-y-5">
          {/* 날짜 헤더 라인 */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h2 className="text-base font-bold text-zinc-900 shrink-0 whitespace-nowrap">
              {formatKoreanDate(selectedDate)}
              {selectedDate === todayStr && (
                <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-zinc-900 text-white align-middle">
                  TODAY
                </span>
              )}
            </h2>

            {viewMode === 'mine' && (
              <>
                <div className="flex-1 min-w-0 flex justify-center">
                  {mySongForDate ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSongQuery('');
                        setSongResults([]);
                        setShowSongModal(true);
                      }}
                      title={`${mySongForDate.track_name} - ${mySongForDate.artist_name}`}
                      className="max-w-full inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-100 hover:bg-stone-200/80 text-zinc-700 text-[11px] font-medium transition"
                    >
                      <Music className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="truncate whitespace-nowrap">
                        {mySongForDate.track_name}
                        <span className="text-zinc-400">
                          {' '}
                          · {mySongForDate.artist_name}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSongQuery('');
                        setSongResults([]);
                        setShowSongModal(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-stone-300 hover:border-zinc-400 text-zinc-400 hover:text-zinc-700 text-[11px] font-medium transition whitespace-nowrap"
                    >
                      <Music className="w-3 h-3 shrink-0" />
                      <span>오늘의 곡 추가</span>
                    </button>
                  )}
                </div>

                <span className="text-xs text-zinc-400 font-medium shrink-0 whitespace-nowrap">
                  {myTodosForDate.filter((t) => t.is_done).length} / {myTodosForDate.length} 완료
                </span>
              </>
            )}
          </div>

          {dataLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
            </div>
          ) : viewMode === 'mine' ? (
            /* VIEW 1: 내 일정 모드 */
            <div className="space-y-4">
              <form onSubmit={handleAddTodo} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newTodoText}
                  onChange={(e) => setNewTodoText(e.target.value)}
                  placeholder="할 일을 입력하고 Enter..."
                  className="flex-1 text-sm bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl px-3.5 py-2.5 outline-none transition placeholder:text-zinc-400"
                />
                <button
                  type="submit"
                  className="p-2.5 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 transition shrink-0"
                  aria-label="할 일 추가"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              {myTodosForDate.length === 0 ? (
                <div className="py-12 text-center text-zinc-400 text-xs space-y-1">
                  <p>등록된 할 일이 없습니다.</p>
                  <p className="text-zinc-300">위 입력창에서 오늘의 할 일을 추가해 보세요.</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {myTodosForDate.map((todo) => {
                    const isEditing = editingTodoId === todo.id;
                    const isDragging = draggedTodoId === todo.id;
                    const isDragOver = dragOverTodoId === todo.id;

                    return (
                      <li
                        key={todo.id}
                        draggable={!isEditing}
                        onDragStart={(e) => handleDragStart(e, todo.id)}
                        onDragOver={(e) => handleDragOver(e, todo.id)}
                        onDragLeave={() => setDragOverTodoId(null)}
                        onDrop={(e) => handleDrop(e, todo.id)}
                        onDragEnd={() => {
                          setDraggedTodoId(null);
                          setDragOverTodoId(null);
                        }}
                        className={`flex items-center justify-between p-3 rounded-xl bg-stone-50/80 hover:bg-stone-100/80 border transition relative ${
                          isDragging
                            ? 'opacity-40 border-zinc-400'
                            : isDragOver
                            ? 'border-zinc-900 bg-stone-100'
                            : 'border-stone-100'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-2 flex-1">
                            <input
                              type="text"
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit(todo.id);
                                if (e.key === 'Escape') cancelEdit();
                              }}
                              autoFocus
                              className="flex-1 text-sm bg-white border border-zinc-300 rounded-lg px-2.5 py-1 outline-none text-zinc-900"
                            />
                            <button
                              onClick={() => saveEdit(todo.id)}
                              className="px-2.5 py-1 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800"
                            >
                              저장
                            </button>
                            <button
                              onClick={cancelEdit}
                              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <span
                                title="드래그해서 순서 변경"
                                className="cursor-grab active:cursor-grabbing text-zinc-300 hover:text-zinc-500 shrink-0"
                              >
                                <GripVertical className="w-4 h-4" />
                              </span>
                              <button
                                onClick={() => toggleTodo(todo)}
                                className={`w-5 h-5 rounded-md flex items-center justify-center border transition shrink-0 ${
                                  todo.is_done
                                    ? 'bg-zinc-900 border-zinc-900 text-white'
                                    : 'border-zinc-300 bg-white'
                                }`}
                              >
                                {todo.is_done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              </button>
                              <span
                                onClick={() => startEditing(todo)}
                                title="클릭해서 수정"
                                className={`text-sm transition cursor-pointer truncate flex-1 ml-1 ${
                                  todo.is_done ? 'line-through text-zinc-400' : 'text-zinc-800 font-medium'
                                }`}
                              >
                                {todo.title}
                              </span>
                              {todo.is_private && (
                                <span
                                  title="나만 보기 (함께 보기에 표시되지 않음)"
                                  className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-stone-200/80 text-zinc-500 shrink-0"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>

                            <div className="relative" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => setOpenMenuId(openMenuId === todo.id ? null : todo.id)}
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-stone-200/70 transition"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>

                              {openMenuId === todo.id && (
                                <div className="absolute right-0 mt-1 w-44 bg-white rounded-xl shadow-lg border border-stone-200 py-1.5 z-30 text-xs">
                                  <button
                                    onClick={() => startEditing(todo)}
                                    className="w-full px-3.5 py-2 text-left hover:bg-stone-50 flex items-center gap-2 text-zinc-700 font-medium"
                                  >
                                    <Pencil className="w-3.5 h-3.5 text-zinc-500" />
                                    수정하기
                                  </button>
                                  <button
                                    onClick={() => togglePrivate(todo)}
                                    className="w-full px-3.5 py-2 text-left hover:bg-stone-50 flex items-center gap-2 text-zinc-700 font-medium"
                                  >
                                    {todo.is_private ? (
                                      <>
                                        <Unlock className="w-3.5 h-3.5 text-zinc-500" />
                                        나만 보기 해제
                                      </>
                                    ) : (
                                      <>
                                        <Lock className="w-3.5 h-3.5 text-zinc-500" />
                                        나만 보기
                                      </>
                                    )}
                                  </button>
                                  <button
                                    onClick={() => repeatTomorrow(todo)}
                                    className="w-full px-3.5 py-2 text-left hover:bg-stone-50 flex items-center gap-2 text-zinc-700 font-medium"
                                  >
                                    <Copy className="w-3.5 h-3.5 text-zinc-500" />
                                    내일 또 하기
                                  </button>
                                  <button
                                    onClick={() => openCopyToOtherDay(todo)}
                                    className="w-full px-3.5 py-2 text-left hover:bg-stone-50 flex items-center gap-2 text-zinc-700 font-medium"
                                  >
                                    <CalendarIcon className="w-3.5 h-3.5 text-zinc-500" />
                                    다른 날 또 하기
                                  </button>
                                  <button
                                    onClick={() => postponeToTomorrow(todo)}
                                    className="w-full px-3.5 py-2 text-left hover:bg-stone-50 flex items-center gap-2 text-amber-600 font-medium"
                                  >
                                    <ArrowRight className="w-3.5 h-3.5" />
                                    내일로 미루기
                                  </button>
                                  <div className="my-1 border-t border-stone-100" />
                                  <button
                                    onClick={() => deleteTodo(todo.id)}
                                    className="w-full px-3.5 py-2 text-left hover:bg-rose-50 flex items-center gap-2 text-rose-500 font-medium"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    삭제하기
                                  </button>
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            /* VIEW 2: 함께 보기 모드 */
            <div className="space-y-4">
              {togetherFeed.map(({ user, song, items }) => {
                const isMe = user.id === myUserId;
                const doneCount = items.filter((i) => i.is_done).length;

                return (
                  <div
                    key={user.id}
                    className={`p-4 rounded-2xl border ${
                      isMe ? 'bg-stone-50/90 border-stone-200' : 'bg-white border-stone-100 shadow-xs'
                    } space-y-3`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-zinc-900 text-white text-xs font-bold flex items-center justify-center">
                          {user.name?.[0] || 'U'}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-zinc-900">
                              {user.name}
                            </span>
                            {isMe && (
                              <>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-700">
                                  나
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openSettingsModal('followers')}
                                  title="설정 및 내 프로필"
                                  className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-stone-200/70 transition"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400">{user.handle}</p>
                        </div>
                      </div>

                      <span className="text-xs font-medium text-zinc-400">
                        {doneCount}/{items.length} 완료
                      </span>
                    </div>

                    {!song && items.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-2">등록된 할 일이 없습니다.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {song && (
                          <li className="flex items-center gap-2.5 text-sm py-1">
                            <span className="w-4 h-4 flex items-center justify-center shrink-0 text-zinc-500">
                              <Music className="w-3.5 h-3.5" />
                            </span>
                            <span className="truncate text-zinc-700">
                              {song.track_name}
                              <span className="text-zinc-400">
                                {' '}
                                · {song.artist_name}
                              </span>
                            </span>
                          </li>
                        )}

                        {items.map((item) => {
                          const myReaction = !isMe
                            ? sentReactions.find((r) => r.todo_id === item.id)
                            : null;
                          const isMenuOpen = openTogetherMenuId === item.id;

                          return (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-sm py-1 relative"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <button
                                  disabled={!isMe}
                                  onClick={() => isMe && toggleTodo(item)}
                                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                    item.is_done
                                      ? 'bg-zinc-900 border-zinc-900 text-white'
                                      : 'border-zinc-300 bg-white'
                                  } ${!isMe ? 'cursor-default' : 'cursor-pointer'}`}
                                >
                                  {item.is_done && <Check className="w-3 h-3 stroke-[2.5]" />}
                                </button>
                                <span
                                  className={`truncate ${
                                    item.is_done
                                      ? 'line-through text-zinc-400'
                                      : 'text-zinc-700'
                                  }`}
                                >
                                  {item.title}
                                </span>
                              </div>

                              {/* 친구 할 일 우측 반응/알림 버튼 */}
                              {!isMe && (
                                <div
                                  className="relative shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {item.is_done && myReaction ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenTogetherMenuId(
                                          isMenuOpen ? null : item.id
                                        )
                                      }
                                      title="반응 수정 또는 삭제"
                                      className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-full bg-stone-100 hover:bg-stone-200/80 text-sm leading-none transition"
                                    >
                                      {myReaction.emoji}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenTogetherMenuId(
                                          isMenuOpen ? null : item.id
                                        )
                                      }
                                      title={
                                        item.is_done
                                          ? '반응 보내기'
                                          : '알림 보내기'
                                      }
                                      className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-stone-100 transition"
                                    >
                                      <MoreHorizontal className="w-4 h-4" />
                                    </button>
                                  )}

                                  {isMenuOpen && (
                                    <div className="absolute right-0 mt-1 bg-white rounded-2xl shadow-lg border border-stone-200 p-2 z-30">
                                      {!item.is_done ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleSendRemind(item, user)
                                          }
                                          className="px-3 py-1.5 rounded-xl hover:bg-stone-100 flex items-center gap-1.5 text-xs font-semibold text-zinc-700 whitespace-nowrap transition"
                                        >
                                          <Bell className="w-3.5 h-3.5 text-zinc-500" />
                                          알림 보내기
                                        </button>
                                      ) : (
                                        <div className="space-y-1.5">
                                          <div className="flex items-center justify-between px-1">
                                            <span className="text-[10px] font-semibold text-zinc-400">
                                              {myReaction
                                                ? '반응 수정'
                                                : '반응 보내기'}
                                            </span>
                                            {myReaction && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleDeleteReaction(
                                                    myReaction
                                                  )
                                                }
                                                className="text-[10px] font-semibold text-rose-500 hover:text-rose-600 px-1.5 py-0.5 rounded hover:bg-rose-50 transition"
                                              >
                                                삭제
                                              </button>
                                            )}
                                          </div>

                                          <div className="flex items-center gap-1">
                                            {PRESET_EMOJIS.map((emoji) => (
                                              <button
                                                key={emoji}
                                                type="button"
                                                onClick={() =>
                                                  handleSendOrUpdateReaction(
                                                    item,
                                                    user,
                                                    emoji
                                                  )
                                                }
                                                className={`w-7 h-7 rounded-lg flex items-center justify-center text-base hover:bg-stone-100 transition ${
                                                  myReaction?.emoji === emoji
                                                    ? 'bg-stone-100 ring-1 ring-zinc-300'
                                                    : ''
                                                }`}
                                              >
                                                {emoji}
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>

        {/* 디데이 설정 / 확인 / 수정 / 삭제 모달 */}
        {showDDayModal && (
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
            onClick={() => setShowDDayModal(false)}
          >
            <form
              onSubmit={handleSaveDDay}
              className="bg-white rounded-3xl w-full max-w-xs p-5 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-zinc-900" />
                  <h3 className="text-base font-bold text-zinc-900">
                    {myDDay ? '디데이' : '디데이 추가'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDDayModal(false)}
                  className="p-1 rounded-full text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {myDDay && (
                <div className="p-3.5 rounded-2xl bg-stone-100 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 truncate">
                      {myDDay.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {formatKoreanDate(myDDay.target_date)}
                    </p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-white text-zinc-700 shrink-0">
                    {getDDayLabel(myDDay.target_date, todayStr)}
                  </span>
                </div>
              )}

              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">
                    디데이 이름
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={30}
                    value={ddayTitleInput}
                    onChange={(e) => setDdayTitleInput(e.target.value)}
                    placeholder="예: 기말고사, 여행 출발, 기념일"
                    className="w-full text-sm bg-stone-100 rounded-xl px-3.5 py-2.5 outline-none focus:bg-white focus:ring-1 focus:ring-zinc-300 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">
                    목표 날짜
                  </label>
                  <input
                    type="date"
                    required
                    value={ddayDateInput}
                    onChange={(e) => setDdayDateInput(e.target.value)}
                    className="w-full text-sm bg-stone-100 rounded-xl px-3.5 py-2.5 outline-none focus:bg-white focus:ring-1 focus:ring-zinc-300 transition"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {myDDay && (
                  <button
                    type="button"
                    onClick={handleDeleteDDay}
                    className="px-3.5 py-2.5 rounded-xl bg-rose-50 text-rose-500 text-xs font-semibold hover:bg-rose-100 transition shrink-0"
                  >
                    삭제
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingDDay || !ddayTitleInput.trim() || !ddayDateInput}
                  className="flex-1 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {savingDDay && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {myDDay ? '수정 저장' : '디데이 등록'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 오늘의 한 곡 검색 / 상세 확인 / 수정 / 삭제 모달 */}
        {showSongModal && (
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
            onClick={() => setShowSongModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-sm p-5 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Music className="w-4 h-4 text-zinc-900" />
                  <h3 className="text-base font-bold text-zinc-900">
                    {formatKoreanDate(selectedDate)}의 한 곡
                  </h3>
                </div>
                <button
                  onClick={() => setShowSongModal(false)}
                  className="p-1 rounded-full text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {mySongForDate && (
                <div className="flex items-start justify-between p-3.5 rounded-2xl bg-stone-100 gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] text-zinc-400 font-medium mb-0.5">
                      현재 등록된 곡
                    </p>
                    <p className="text-xs font-bold text-zinc-900 break-words">
                      {mySongForDate.track_name}
                    </p>
                    <p className="text-[11px] text-zinc-500 break-words mt-0.5">
                      {mySongForDate.artist_name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSong(mySongForDate.id)}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-rose-500 text-xs font-semibold hover:bg-rose-50 transition shrink-0"
                  >
                    삭제
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={songQuery}
                  onChange={(e) => setSongQuery(e.target.value)}
                  placeholder="노래 제목이나 가수 이름으로 검색..."
                  className="w-full text-sm bg-stone-100 rounded-xl pl-9 pr-3.5 py-2.5 outline-none focus:bg-white focus:ring-1 focus:ring-zinc-300 transition"
                />
              </div>

              <div className="min-h-[160px] max-h-64 overflow-y-auto">
                {searchingSongs ? (
                  <div className="py-12 flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                  </div>
                ) : !songQuery.trim() ? (
                  <div className="py-12 text-center text-xs text-zinc-400 space-y-1">
                    <p>오늘 기록하고 싶은 곡을 검색해 보세요.</p>
                    <p className="text-zinc-300">
                      선택하면 오늘의 곡으로 등록됩니다.
                    </p>
                  </div>
                ) : songResults.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-400">
                    검색 결과가 없어요. 다른 키워드로 찾아보세요.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {songResults.map((track) => (
                      <li key={track.trackId}>
                        <button
                          type="button"
                          disabled={savingSong}
                          onClick={() => handleSelectSong(track)}
                          className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-stone-100 text-left transition gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-zinc-900 truncate">
                              {track.trackName}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              {track.artistName}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-zinc-900 text-white shrink-0">
                            선택
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 심플 설정 모달 (내 프로필 + 친구 초대 링크 복사 + 로그아웃) */}
        {showSettingsModal && myProfile && (
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
            onClick={() => setShowSettingsModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-sm p-5 space-y-5 shadow-xl max-h-[88vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* 헤더 */}
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zinc-900">설정</h3>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="p-1 rounded-full text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. 내 프로필 섹션 */}
              <div className="space-y-3">
                <p className="text-[11px] font-semibold text-zinc-400">
                  내 프로필
                </p>

                <form onSubmit={handleSaveProfile} className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-zinc-900 text-white text-base font-bold flex items-center justify-center shrink-0">
                      {(editNicknameInput.trim() || myProfile.name || 'U')[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] text-zinc-400 truncate">
                        {myProfile.handle}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <input
                          type="text"
                          required
                          maxLength={20}
                          value={editNicknameInput}
                          onChange={(e) => setEditNicknameInput(e.target.value)}
                          placeholder="닉네임 입력"
                          className="flex-1 min-w-0 text-sm font-semibold bg-stone-100 rounded-xl px-3 py-1.5 outline-none focus:bg-white focus:ring-1 focus:ring-zinc-300 transition"
                        />
                        <button
                          type="submit"
                          disabled={
                            savingProfile ||
                            !editNicknameInput.trim() ||
                            editNicknameInput.trim() === myProfile.name
                          }
                          className="px-3 py-1.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition shrink-0 disabled:opacity-40"
                        >
                          {savingProfile ? '저장중' : '변경'}
                        </button>
                      </div>
                    </div>
                  </div>
                </form>

                {/* 팔로워 / 팔로잉 탭 */}
                <div className="grid grid-cols-2 p-1 bg-stone-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setProfileTab('followers')}
                    className={`py-2 text-xs font-semibold rounded-lg transition ${
                      profileTab === 'followers'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-800'
                    }`}
                  >
                    팔로워 {followerProfiles.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setProfileTab('following')}
                    className={`py-2 text-xs font-semibold rounded-lg transition ${
                      profileTab === 'following'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-800'
                    }`}
                  >
                    팔로잉 {followingProfiles.length}
                  </button>
                </div>

                {/* 팔로워 / 팔로잉 목록 */}
                <div className="min-h-[110px] max-h-44 overflow-y-auto">
                  {profileTab === 'followers' ? (
                    followerProfiles.length === 0 ? (
                      <div className="py-8 text-center text-xs text-zinc-400">
                        아직 팔로워가 없어요.
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {followerProfiles.map((user) => {
                          const myFollowRecord = outgoingFollows.find(
                            (f) => f.following_id === user.id
                          );
                          const myStatus = myFollowRecord?.status;

                          return (
                            <li
                              key={`follower-${user.id}`}
                              className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-zinc-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                                  {user.name?.[0] || 'U'}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-zinc-900 truncate">
                                    {user.name}
                                  </p>
                                  <p className="text-xs text-zinc-400 truncate">
                                    {user.handle}
                                  </p>
                                </div>
                              </div>

                              {myStatus === 'accepted' ? (
                                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-stone-200/80 text-zinc-600 shrink-0">
                                  맞팔로우
                                </span>
                              ) : myStatus === 'pending' ? (
                                <button
                                  type="button"
                                  onClick={() => handleFollowAction(user.id)}
                                  className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 hover:bg-amber-200 transition shrink-0"
                                >
                                  요청됨
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleFollowAction(user.id)}
                                  className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-zinc-900 text-white hover:bg-zinc-800 transition shrink-0"
                                >
                                  맞팔 요청
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )
                  ) : followingProfiles.length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-400 space-y-2">
                      <p>팔로잉 중인 친구가 없어요.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSettingsModal(false);
                          setFriendSearchQuery('');
                          setShowFriendModal(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800 transition"
                      >
                        <UserPlus className="w-3 h-3" />
                        친구 찾으러 가기
                      </button>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {followingProfiles.map((user) => (
                        <li
                          key={`following-${user.id}`}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-zinc-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              {user.name?.[0] || 'U'}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-zinc-900 truncate">
                                {user.name}
                              </p>
                              <p className="text-xs text-zinc-400 truncate">
                                {user.handle}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleFollowAction(user.id)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-200 hover:bg-rose-100 text-zinc-700 hover:text-rose-600 text-[11px] font-semibold transition shrink-0"
                          >
                            <UserCheck className="w-3 h-3" />
                            팔로잉
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="border-t border-stone-100" />

              {/* 2. 친구 초대 링크 복사 섹션 */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-zinc-400">
                  친구 초대 링크
                </p>
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-stone-100">
                  <Link2 className="w-4 h-4 text-zinc-400 shrink-0" />
                  <span className="text-xs text-zinc-600 truncate flex-1 select-all">
                    {myInviteUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition flex items-center justify-center gap-1.5"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      복사 완료!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      초대 링크 복사
                    </>
                  )}
                </button>
              </div>

              <div className="border-t border-stone-100" />

              {/* 3. 로그아웃 버튼 */}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-500 text-xs font-semibold transition flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                로그아웃
              </button>
            </div>
          </div>
        )}

        {/* 알림창 (받은 팔로우 신청 + 수락됨 알림 + 친구 할 일 알림/이모지 반응) 모달 */}
        {showNotificationModal && (
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
            onClick={() => setShowNotificationModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-sm p-5 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-zinc-900">알림</h3>
                  {totalUnreadNotifications > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-500">
                      {totalUnreadNotifications}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {(acceptedNotificationProfiles.length > 0 ||
                    receivedInteractionProfiles.length > 0) && (
                    <button
                      onClick={handleDismissAllNotifications}
                      className="text-[11px] font-medium text-zinc-400 hover:text-zinc-700 px-2 py-1 rounded-lg hover:bg-stone-100 transition"
                    >
                      모두 읽음
                    </button>
                  )}
                  <button
                    onClick={() => setShowNotificationModal(false)}
                    className="p-1 rounded-full text-zinc-400 hover:text-zinc-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="min-h-[140px] max-h-80 overflow-y-auto space-y-2.5">
                {totalUnreadNotifications === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-400 space-y-1">
                    <p>새로운 알림이 없어요.</p>
                    <p className="text-zinc-300">
                      팔로우 소식이나 친구가 보낸 할 일 반응이 이곳에 표시됩니다.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* 1. 나에게 들어온 팔로우 신청 목록 */}
                    {incomingRequestProfiles.map(({ follower_id, profile }) => (
                      <div
                        key={`req-${follower_id}`}
                        className="p-3 rounded-2xl bg-stone-50 border border-stone-100 space-y-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-zinc-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {profile.name?.[0] || 'U'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs text-zinc-700 leading-snug">
                              <span className="font-bold text-zinc-900">
                                {profile.name}
                              </span>
                              <span className="text-zinc-400 ml-1">
                                ({profile.handle})
                              </span>
                              님이 팔로우를 신청했어요.
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() =>
                              handleRespondFollowRequest(follower_id, true)
                            }
                            className="py-1.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition"
                          >
                            수락
                          </button>
                          <button
                            onClick={() =>
                              handleRespondFollowRequest(follower_id, false)
                            }
                            className="py-1.5 rounded-xl bg-stone-200/80 text-zinc-700 text-xs font-semibold hover:bg-stone-300 transition"
                          >
                            거절
                          </button>
                        </div>
                      </div>
                    ))}

                    {/* 2. 친구가 내 할 일에 보낸 알림(찌르기) 및 이모지 반응 */}
                    {receivedInteractionProfiles.map((item) => (
                      <div
                        key={`inter-${item.id}`}
                        className="p-3 rounded-2xl bg-stone-50 border border-stone-100 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-zinc-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {item.type === 'reaction' && item.emoji
                              ? item.emoji
                              : item.senderProfile.name?.[0] || 'U'}
                          </div>
                          <p className="text-xs text-zinc-700 leading-snug break-keep">
                            <span className="font-bold text-zinc-900">
                              {item.senderProfile.name}
                            </span>
                            님이 ‘
                            <span className="font-semibold text-zinc-900">
                              {item.todo_title}
                            </span>
                            ’{' '}
                            {item.type === 'reaction'
                              ? `에 ${item.emoji} 를 보냈어요.`
                              : '를 알렸어요.'}
                          </p>
                        </div>

                        <button
                          onClick={() => handleDismissInteraction(item.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-zinc-700 text-[11px] font-semibold hover:bg-stone-100 transition shrink-0"
                        >
                          확인
                        </button>
                      </div>
                    ))}

                    {/* 3. 상대방이 내 팔로우 요청을 수락한 알림 목록 */}
                    {acceptedNotificationProfiles.map(
                      ({ following_id, profile }) => (
                        <div
                          key={`acc-${following_id}`}
                          className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-100 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              {profile.name?.[0] || 'U'}
                            </div>
                            <p className="text-xs text-zinc-700 leading-snug">
                              <span className="font-bold text-zinc-900">
                                {profile.name}
                              </span>
                              <span className="text-zinc-400 ml-1">
                                ({profile.handle})
                              </span>
                              님이 팔로잉 요청을 수락하였습니다.
                            </p>
                          </div>

                          <button
                            onClick={() =>
                              handleDismissAcceptedNotification(following_id)
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-zinc-700 text-[11px] font-semibold hover:bg-stone-100 transition shrink-0"
                          >
                            확인
                          </button>
                        </div>
                      )
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 다른 날 또 하기 모달 */}
        {copyModalTodo && (
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
            onClick={() => setCopyModalTodo(null)}
          >
            <div
              className="bg-white rounded-2xl w-full max-w-xs p-5 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-zinc-900">다른 날 또 하기</h3>
                <button
                  onClick={() => setCopyModalTodo(null)}
                  className="text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-zinc-500 truncate">"{copyModalTodo.title}"</p>
              <input
                type="date"
                value={customTargetDate}
                onChange={(e) => setCustomTargetDate(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-xl px-3 py-2 outline-none focus:border-zinc-900"
              />
              <button
                onClick={confirmCopyToOtherDay}
                className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition"
              >
                선택한 날짜에 추가
              </button>
            </div>
          </div>
        )}

        {/* 친구 찾기 모달 */}
        {showFriendModal && (
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
            onClick={() => setShowFriendModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-sm p-5 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zinc-900">친구 찾기</h3>
                <button
                  onClick={() => setShowFriendModal(false)}
                  className="p-1 rounded-full text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={friendSearchQuery}
                  onChange={(e) => setFriendSearchQuery(e.target.value)}
                  placeholder="닉네임 또는 @아이디로 검색..."
                  className="w-full text-sm bg-stone-100 rounded-xl pl-9 pr-3.5 py-2.5 outline-none focus:bg-white focus:ring-1 focus:ring-zinc-300 transition"
                />
              </div>

              <div className="min-h-[140px] max-h-64 overflow-y-auto">
                {!cleanedSearchKeyword ? (
                  <div className="py-10 text-center text-xs text-zinc-400 space-y-1">
                    <p>친구의 닉네임이나 @아이디를 입력해 주세요.</p>
                    <p className="text-zinc-300">첫 글자부터 일치하는 사용자만 표시됩니다.</p>
                  </div>
                ) : searchableUsers.length === 0 ? (
                  <div className="py-10 text-center text-xs text-zinc-400">
                    일치하는 친구를 찾을 수 없어요.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {searchableUsers.map((user) => {
                      const followRecord = outgoingFollows.find(
                        (f) => f.following_id === user.id
                      );
                      const status = followRecord?.status;

                      return (
                        <li
                          key={user.id}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-zinc-900 text-white text-xs font-bold flex items-center justify-center">
                              {user.name?.[0] || 'U'}
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-zinc-900">
                                {user.name}
                              </p>
                              <p className="text-xs text-zinc-400">{user.handle}</p>
                            </div>
                          </div>

                          <button
                            onClick={() => handleFollowAction(user.id)}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                              status === 'accepted'
                                ? 'bg-stone-200 text-zinc-700 hover:bg-stone-300'
                                : status === 'pending'
                                ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                                : 'bg-zinc-900 text-white hover:bg-zinc-800'
                            }`}
                          >
                            {status === 'accepted' ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                팔로잉
                              </>
                            ) : status === 'pending' ? (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                요청됨
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3.5 h-3.5" />
                                팔로우 요청
                              </>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 토스트 메시지 */}
        {toastMessage && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-zinc-900 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg z-50">
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}