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
  Copy,
  ArrowRight,
  Trash2,
  UserPlus,
  UserCheck,
  X,
  Sparkles,
  Pencil,
  LogOut,
  Search,
  Loader2,
} from 'lucide-react';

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

  // 앱 데이터 상태
  const [myProfile, setMyProfile] = useState(null);
  const [allProfiles, setAllProfiles] = useState([]);
  const [followingIds, setFollowingIds] = useState([]);
  const [todos, setTodos] = useState([]);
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

  // 수정 모드 상태
  const [editingTodoId, setEditingTodoId] = useState(null);
  const [editingText, setEditingText] = useState('');

  // 모달 & 검색 & 토스트 상태
  const [copyModalTodo, setCopyModalTodo] = useState(null);
  const [customTargetDate, setCustomTargetDate] = useState(tomorrowStr);
  const [showFriendModal, setShowFriendModal] = useState(false);
  const [friendSearchQuery, setFriendSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 2400);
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

  // 2. 로그인 시 프로필, 투두, 팔로우 데이터 불러오기 + 실시간 동기화 구독
  useEffect(() => {
    if (!session?.user) {
      setMyProfile(null);
      setTodos([]);
      setFollowingIds([]);
      return;
    }

    const userId = session.user.id;

    const fetchAllData = async () => {
      setDataLoading(true);
      try {
        // 모든 유저 프로필 불러오기
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: true });

        if (profilesData) {
          setAllProfiles(profilesData);
          const me = profilesData.find((p) => p.id === userId);
          setMyProfile(me || null);
        }

        // 내가 팔로우 중인 친구 ID 목록
        const { data: followsData } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', userId);

        if (followsData) {
          setFollowingIds(followsData.map((f) => f.following_id));
        }

        // 할 일 목록 불러오기
        const { data: todosData } = await supabase
          .from('todos')
          .select('*')
          .order('created_at', { ascending: true });

        if (todosData) {
          setTodos(todosData);
        }
      } finally {
        setDataLoading(false);
      }
    };

    fetchAllData();

    // 실시간(Realtime) DB 변경 감지 (PC <-> 모바일 즉시 동기화)
    const channel = supabase
      .channel('realtime-todos')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'todos' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setTodos((prev) =>
              prev.some((t) => t.id === payload.new.id) ? prev : [...prev, payload.new]
            );
          } else if (payload.eventType === 'UPDATE') {
            setTodos((prev) =>
              prev.map((t) => (t.id === payload.new.id ? payload.new : t))
            );
          } else if (payload.eventType === 'DELETE') {
            setTodos((prev) => prev.filter((t) => t.id !== payload.old.id));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session]);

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
    await supabase.auth.signOut();
    showToast('로그아웃되었습니다.');
  };

  // 할 일 추가
  const handleAddTodo = async (e) => {
    e.preventDefault();
    if (!newTodoText.trim() || !session?.user) return;
    const title = newTodoText.trim();
    setNewTodoText('');

    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: session.user.id,
        date: selectedDate,
        title,
        is_done: false,
      })
      .select()
      .single();

    if (error) {
      showToast('저장에 실패했어요: ' + error.message);
      return;
    }

    if (data) {
      setTodos((prev) => (prev.some((t) => t.id === data.id) ? prev : [...prev, data]));
    }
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
      })
      .select()
      .single();

    if (!error && data) {
      setTodos((prev) => (prev.some((t) => t.id === data.id) ? prev : [...prev, data]));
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
    setCopyModalTodo(null);

    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: session.user.id,
        date: targetDate,
        title,
        is_done: false,
      })
      .select()
      .single();

    if (!error && data) {
      setTodos((prev) => (prev.some((t) => t.id === data.id) ? prev : [...prev, data]));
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

  // 친구 팔로우 / 언팔로우 토글
  const toggleFollow = async (targetUserId) => {
    const myId = session.user.id;
    const isCurrentlyFollowing = followingIds.includes(targetUserId);

    if (isCurrentlyFollowing) {
      setFollowingIds((prev) => prev.filter((id) => id !== targetUserId));
      await supabase
        .from('follows')
        .delete()
        .eq('follower_id', myId)
        .eq('following_id', targetUserId);
    } else {
      setFollowingIds((prev) => [...prev, targetUserId]);
      await supabase
        .from('follows')
        .insert({ follower_id: myId, following_id: targetUserId });
    }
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

  const myUserId = session?.user?.id;

  // 선택된 날짜의 내 할 일
  const myTodosForDate = useMemo(
    () => todos.filter((t) => t.user_id === myUserId && t.date === selectedDate),
    [todos, myUserId, selectedDate]
  );

  // 함께 보기 피드 데이터 (나 + 팔로우 중인 친구들)
  const togetherFeed = useMemo(() => {
    if (!myProfile) return [];
    const followedFriends = allProfiles.filter((p) => followingIds.includes(p.id));
    const activeUsers = [myProfile, ...followedFriends];

    return activeUsers.map((user) => ({
      user,
      items: todos.filter((t) => t.user_id === user.id && t.date === selectedDate),
    }));
  }, [myProfile, allProfiles, followingIds, todos, selectedDate]);

  // 친구 검색 필터링 (나를 제외한 전체 가입자)
  const searchableUsers = useMemo(() => {
    const q = friendSearchQuery.trim().toLowerCase();
    return allProfiles
      .filter((p) => p.id !== myUserId)
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q)
      );
  }, [allProfiles, myUserId, friendSearchQuery]);

  // 로딩 중 화면
  if (authLoading) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  // 비로그인 시 로그인 / 회원가입 화면
  if (!session) {
    return (
      <div className="min-h-screen bg-stone-100 text-zinc-900 flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border border-stone-200/80 p-7 space-y-6">
          <div className="space-y-1.5 text-center">
            <div className="inline-flex items-center gap-2 justify-center">
              <div className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
              <h1 className="text-xl font-bold tracking-tight">mono.todo</h1>
            </div>
            <p className="text-xs text-zinc-400">
              군더더기 없는 하루 기록 & 친구와 함께하는 투두
            </p>
          </div>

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

  // 로그인 후 메인 투두 앱 화면
  return (
    <div
      className="min-h-screen bg-stone-100 text-zinc-900 flex justify-center py-0 sm:py-6 px-0 sm:px-4 font-sans"
      onClick={() => setOpenMenuId(null)}
    >
      <div className="w-full max-w-md bg-white sm:rounded-3xl sm:shadow-xl sm:border sm:border-stone-200/80 flex flex-col min-h-screen sm:min-h-[820px] relative overflow-hidden">
        
        {/* 상단 헤더 & 뷰 모드 스위처 */}
        <header className="px-5 pt-6 pb-3 bg-white sticky top-0 z-20 border-b border-stone-100">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
              <h1 className="text-lg font-bold tracking-tight text-zinc-900">mono.todo</h1>
              {myProfile && (
                <span className="text-[11px] text-zinc-400 font-medium ml-1">
                  {myProfile.handle}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {viewMode === 'together' && (
                <button
                  onClick={() => setShowFriendModal(true)}
                  className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 transition"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  친구 찾기
                </button>
              )}
              <button
                onClick={handleLogout}
                title="로그아웃"
                className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-stone-100 transition"
              >
                <LogOut className="w-4 h-4" />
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
              함께 보기 ({followingIds.length + 1})
            </button>
          </div>
        </header>

        {/* 미니멀 캘린더 영역 */}
        <section className="px-5 pt-4 pb-3 border-b border-stone-100 bg-stone-50/40">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-bold text-zinc-800">
              {currentMonth.getFullYear()}년 {currentMonth.getMonth() + 1}월
            </span>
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
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-zinc-900">
              {formatKoreanDate(selectedDate)}
              {selectedDate === todayStr && (
                <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-900 text-white align-middle">
                  TODAY
                </span>
              )}
            </h2>

            {viewMode === 'mine' && (
              <span className="text-xs text-zinc-400 font-medium">
                {myTodosForDate.filter((t) => t.is_done).length} / {myTodosForDate.length} 완료
              </span>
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

                    return (
                      <li
                        key={todo.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-stone-50/80 hover:bg-stone-100/80 border border-stone-100 transition relative"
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
                            <div className="flex items-center gap-3 flex-1 min-w-0">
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
                                className={`text-sm transition cursor-pointer truncate flex-1 ${
                                  todo.is_done ? 'line-through text-zinc-400' : 'text-zinc-800 font-medium'
                                }`}
                              >
                                {todo.title}
                              </span>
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
              {togetherFeed.map(({ user, items }) => {
                const isMe = user.id === myUserId;
                const doneCount = items.filter((i) => i.is_done).length;

                return (
                  <div
                    key={user.id}
                    className={`p-4 rounded-2xl border transition ${
                      isMe
                        ? 'bg-white border-zinc-300 shadow-2xs'
                        : 'bg-stone-50/70 border-stone-200/70'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                            user.color || 'bg-zinc-900 text-white'
                          }`}
                        >
                          {user.name[0]}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-zinc-900">{user.name}</span>
                            {isMe && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-200 text-zinc-700 font-semibold">
                                나
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400">{user.handle}</p>
                        </div>
                      </div>

                      <span className="text-xs font-semibold text-zinc-500">
                        {items.length > 0 ? `${doneCount}/${items.length}` : '일정 없음'}
                      </span>
                    </div>

                    {items.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-2 pl-1">
                        이 날 등록된 할 일이 없어요.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {items.map((item) => (
                          <li key={item.id} className="flex items-center gap-2.5 py-1">
                            {isMe ? (
                              <button
                                onClick={() => toggleTodo(item)}
                                className={`w-4 h-4 rounded flex items-center justify-center border transition shrink-0 ${
                                  item.is_done
                                    ? 'bg-zinc-900 border-zinc-900 text-white'
                                    : 'border-zinc-300 bg-white'
                                }`}
                              >
                                {item.is_done && <Check className="w-3 h-3 stroke-[2.5]" />}
                              </button>
                            ) : (
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                  item.is_done
                                    ? 'bg-zinc-400 border-zinc-400 text-white'
                                    : 'border-zinc-300 bg-white'
                                }`}
                              >
                                {item.is_done && <Check className="w-3 h-3 stroke-[2.5]" />}
                              </span>
                            )}

                            <span
                              className={`text-xs ${
                                item.is_done ? 'line-through text-zinc-400' : 'text-zinc-700'
                              }`}
                            >
                              {item.title}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}

              {followingIds.length === 0 && (
                <div className="p-4 rounded-2xl bg-stone-50 border border-dashed border-stone-200 text-center space-y-2">
                  <p className="text-xs text-zinc-500">
                    아직 팔로우한 친구가 없습니다.
                  </p>
                  <button
                    onClick={() => setShowFriendModal(true)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-full bg-zinc-900 text-white hover:bg-zinc-800 transition"
                  >
                    + 친구 찾아서 팔로우하기
                  </button>
                </div>
              )}
            </div>
          )}
        </main>

        {/* 모달 1: 다른 날 또 하기 날짜 선택 */}
        {copyModalTodo && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center p-5 z-40">
            <div className="bg-white rounded-2xl p-5 w-full max-w-xs shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-zinc-900">다른 날 또 하기</h3>
                <button
                  onClick={() => setCopyModalTodo(null)}
                  className="text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-zinc-500 bg-stone-100 p-2.5 rounded-lg truncate">
                "{copyModalTodo.title}"
              </p>
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1.5">
                  복제할 날짜 선택
                </label>
                <input
                  type="date"
                  value={customTargetDate}
                  onChange={(e) => setCustomTargetDate(e.target.value)}
                  className="w-full text-sm border border-stone-200 rounded-xl px-3 py-2 outline-none focus:border-zinc-900"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setCopyModalTodo(null)}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-stone-100 text-zinc-600 hover:bg-stone-200"
                >
                  취소
                </button>
                <button
                  onClick={confirmCopyToOtherDay}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-zinc-900 text-white hover:bg-zinc-800"
                >
                  이 날에 추가
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 모달 2: 실제 가입자 검색 & 팔로우 관리 */}
        {showFriendModal && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center p-5 z-40">
            <div className="bg-white rounded-2xl p-5 w-full max-w-xs shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-zinc-900">친구 찾기 & 팔로우</h3>
                <button
                  onClick={() => setShowFriendModal(false)}
                  className="text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={friendSearchQuery}
                  onChange={(e) => setFriendSearchQuery(e.target.value)}
                  placeholder="닉네임 또는 @아이디 검색..."
                  className="w-full text-xs bg-stone-100 rounded-xl pl-8 pr-3 py-2 outline-none focus:bg-white focus:border focus:border-zinc-300"
                />
              </div>

              {searchableUsers.length === 0 ? (
                <p className="text-xs text-zinc-400 text-center py-6">
                  아직 가입한 다른 친구가 없어요.
                  <br />
                  친구에게 앱 주소를 공유해 가입시켜 보세요!
                </p>
              ) : (
                <ul className="space-y-2.5 max-h-60 overflow-y-auto">
                  {searchableUsers.map((friend) => {
                    const isFollowing = followingIds.includes(friend.id);
                    return (
                      <li key={friend.id} className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              friend.color || 'bg-zinc-800 text-white'
                            }`}
                          >
                            {friend.name[0]}
                          </div>
                          <div className="truncate">
                            <p className="text-xs font-bold text-zinc-800 truncate">
                              {friend.name}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {friend.handle}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => toggleFollow(friend.id)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1 transition shrink-0 ${
                            isFollowing
                              ? 'bg-stone-100 text-zinc-700 hover:bg-stone-200'
                              : 'bg-zinc-900 text-white hover:bg-zinc-800'
                          }`}
                        >
                          {isFollowing ? (
                            <>
                              <UserCheck className="w-3 h-3" /> 팔로잉
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3 h-3" /> 팔로우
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
        )}

        {/* 하단 알림 토스트 */}
        {toastMessage && (
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-zinc-900 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg flex items-center gap-1.5 whitespace-nowrap z-50">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}