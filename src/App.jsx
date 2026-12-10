import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  AlertTriangle,
  Ban,
  User,
  Camera,
  Download,
} from 'lucide-react';

// 추천 이모지 프리셋
const PRESET_EMOJIS = ['👏', '🔥', '❤️', '👍', '🎉', '🥳'];

// 신고 사유 카테고리
const REPORT_CATEGORIES = [
  '스팸 및 홍보성 활동',
  '욕설 및 비방',
  '부적절한 닉네임 또는 프로필',
  '기타 (직접 입력)',
];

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

// 스냅샷용 날짜/영문 요일 헬퍼 ('12 / 11', 'FRI')
const formatSnapshotDateParts = (dateStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const engDays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return {
    dateLabel: `${String(m).padStart(2, '0')} / ${String(d).padStart(2, '0')}`,
    dayEng: engDays[date.getDay()],
  };
};

// D-Day 계산 헬퍼 (기준일 대비 목표일)
const getDDayLabel = (targetDateStr, baseDateStr) => {
  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  const [ny, nm, nd] = baseDateStr.split('-').map(Number);
  const target = new Date(ty, tm - 1, td);
  const base = new Date(ny, nm - 1, nd);
  const diffDays = Math.round((target - base) / (1000 * 60 * 60 * 24));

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

// iTunes 곡 검색 헬퍼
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

// Canvas 텍스트 말줄임 헬퍼
const truncateCanvasText = (ctx, text, maxWidth) => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 0 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
};

// Canvas 둥근 사각형 경로 헬퍼
const drawRoundRectPath = (ctx, x, y, w, h, r) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

// 시안 디자인 기반 고해상도 스냅샷 PNG 생성기
const renderSnapshotDataUrl = ({
  identityText,
  completionRate,
  dateLabel,
  dayEng,
  ddayText,
  todos,
  song,
}) => {
  const scale = 3;
  const width = 360;
  const padX = 28;
  const topPad = 26;
  const bottomPad = 28;

  const headerHeight = 28;
  const dateTopGap = 24;
  const dateHeight = 54;
  const ddayHeight = ddayText ? 26 : 0;
  const listTopGap = 32;
  const itemRowHeight = 32;
  const emptyListHeight = 36;
  const listHeight =
    todos.length > 0 ? todos.length * itemRowHeight : emptyListHeight;
  const songTopGap = song ? 34 : 0;
  const songCardHeight = song ? 116 : 0;

  const height =
    topPad +
    headerHeight +
    dateTopGap +
    dateHeight +
    ddayHeight +
    listTopGap +
    listHeight +
    songTopGap +
    songCardHeight +
    bottomPad;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const fontStack =
    '-apple-system, BlinkMacSystemFont, "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

  // 1. 배경 & 외곽 보더
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, width - 1.5, height - 1.5);

  let y = topPad;

  // 2. 최상단 헤더: ● mntd + @handle(또는 닉네임) / 우측 75% + 배터리 아이콘
  ctx.fillStyle = '#09090B';
  ctx.beginPath();
  ctx.arc(padX + 4.5, y + 11, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `700 15px ${fontStack}`;
  ctx.fillStyle = '#09090B';
  ctx.textBaseline = 'middle';
  const logoText = 'mntd';
  ctx.fillText(logoText, padX + 15, y + 11.5);
  const logoWidth = ctx.measureText(logoText).width;

  const batW = 34;
  const batH = 16;
  const batCapW = 2.5;
  const batCapH = 7;
  const batX = width - padX - batW - batCapW;
  const batY = y + 3.5;

  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = 1.5;
  drawRoundRectPath(ctx, batX, batY, batW, batH, 4);
  ctx.stroke();

  ctx.fillStyle = '#3F3F46';
  drawRoundRectPath(
    ctx,
    batX + batW + 0.5,
    batY + (batH - batCapH) / 2,
    batCapW,
    batCapH,
    1.2
  );
  ctx.fill();

  const innerPad = 2.5;
  const maxFillW = batW - innerPad * 2;
  const fillW = Math.max(0, Math.min(maxFillW, (maxFillW * completionRate) / 100));
  if (fillW > 0) {
    ctx.fillStyle = '#18181B';
    drawRoundRectPath(
      ctx,
      batX + innerPad,
      batY + innerPad,
      fillW,
      batH - innerPad * 2,
      2
    );
    ctx.fill();
  }

  const rateStr = `${completionRate}%`;
  ctx.font = `700 13.5px ${fontStack}`;
  ctx.fillStyle = '#27272A';
  const rateWidth = ctx.measureText(rateStr).width;
  const rateX = batX - 7 - rateWidth;
  ctx.fillText(rateStr, rateX, y + 11.5);

  if (identityText) {
    const idX = padX + 15 + logoWidth + 9;
    const maxIdWidth = Math.max(40, rateX - idX - 10);
    ctx.font = `400 14.5px ${fontStack}`;
    ctx.fillStyle = '#3F3F46';
    const safeId = truncateCanvasText(ctx, identityText, maxIdWidth);
    ctx.fillText(safeId, idX, y + 11.5);
  }

  y += headerHeight + dateTopGap;

  // 3. 날짜('12 / 11') + 요일('FRI')
  ctx.font = `700 44px ${fontStack}`;
  ctx.fillStyle = '#09090B';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(dateLabel, padX, y + 40);
  const dateWidth = ctx.measureText(dateLabel).width;

  ctx.font = `700 22px ${fontStack}`;
  ctx.fillStyle = '#09090B';
  ctx.fillText(dayEng, padX + dateWidth + 14, y + 40);

  y += dateHeight;

  // 4. 디데이 (등록 및 포함 선택 시)
  if (ddayText) {
    ctx.font = `400 15px ${fontStack}`;
    ctx.fillStyle = '#27272A';
    ctx.fillText(ddayText, padX + 2, y + 16);
    y += ddayHeight;
  }

  y += listTopGap;

  // 5. 오늘 할 일 리스트 (■ 취소선 / □ 미완료)
  if (todos.length === 0) {
    ctx.font = `400 14px ${fontStack}`;
    ctx.fillStyle = '#A1A1AA';
    ctx.textBaseline = 'middle';
    ctx.fillText('등록된 할 일이 없습니다.', padX + 2, y + 14);
    y += emptyListHeight;
  } else {
    todos.forEach((todo) => {
      const boxSize = 10.5;
      const boxX = padX + 3;
      const boxY = y + 6;

      if (todo.is_done) {
        ctx.fillStyle = '#09090B';
        ctx.fillRect(boxX, boxY, boxSize, boxSize);
      } else {
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxSize - 1, boxSize - 1);
      }

      const textX = boxX + boxSize + 11;
      const maxTextW = width - padX - textX;
      ctx.font = `400 15px ${fontStack}`;
      ctx.fillStyle = '#18181B';
      ctx.textBaseline = 'middle';
      const displayTitle = truncateCanvasText(ctx, todo.title, maxTextW);
      const textCenterY = boxY + boxSize / 2 + 0.5;
      ctx.fillText(displayTitle, textX, textCenterY);

      if (todo.is_done) {
        const titleWidth = ctx.measureText(displayTitle).width;
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(textX - 1, textCenterY);
        ctx.lineTo(textX + titleWidth + 1, textCenterY);
        ctx.stroke();
      }

      y += itemRowHeight;
    });
  }

  // 6. 오늘의 한 곡 플레이어 카드 (등록한 경우)
  if (song) {
    y += songTopGap;
    const cardX = padX;
    const cardW = width - padX * 2;
    const cardH = songCardHeight;

    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 1.5;
    drawRoundRectPath(ctx, cardX, y, cardW, cardH, 18);
    ctx.stroke();

    const innerLeft = cardX + 28;
    const innerRight = cardX + cardW - 28;
    const innerW = innerRight - innerLeft;

    ctx.font = `700 13.5px ${fontStack}`;
    ctx.fillStyle = '#09090B';
    ctx.textBaseline = 'alphabetic';
    const safeTrack = truncateCanvasText(ctx, song.track_name, innerW);
    ctx.fillText(safeTrack, innerLeft, y + 29);

    ctx.font = `400 11px ${fontStack}`;
    ctx.fillStyle = '#27272A';
    const safeArtist = truncateCanvasText(ctx, song.artist_name, innerW);
    ctx.fillText(safeArtist, innerLeft, y + 44);

    const barY = y + 60;
    ctx.font = `500 9.5px ${fontStack}`;
    ctx.fillStyle = '#27272A';
    ctx.textBaseline = 'middle';
    ctx.fillText('1:40', cardX + 14, barY);

    const endLabel = '3:15';
    const endLabelW = ctx.measureText(endLabel).width;
    ctx.fillText(endLabel, cardX + cardW - 14 - endLabelW, barY);

    const trackStartX = cardX + 42;
    const trackEndX = cardX + cardW - 42;
    const trackW = trackEndX - trackStartX;
    const knobX = trackStartX + trackW * 0.58;

    ctx.strokeStyle = '#A1A1AA';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(trackStartX, barY);
    ctx.lineTo(trackEndX, barY);
    ctx.stroke();

    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(trackStartX, barY);
    ctx.lineTo(knobX, barY);
    ctx.stroke();

    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.arc(knobX, barY, 4.2, 0, Math.PI * 2);
    ctx.fill();

    const ctrlY = y + 90;
    const centerX = cardX + cardW / 2;

    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.arc(centerX, ctrlY, 13.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(centerX - 3.5, ctrlY - 5.5);
    ctx.lineTo(centerX + 6, ctrlY);
    ctx.lineTo(centerX - 3.5, ctrlY + 5.5);
    ctx.closePath();
    ctx.fill();

    const prevX = centerX - 36;
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.moveTo(prevX, ctrlY - 5);
    ctx.lineTo(prevX - 8, ctrlY);
    ctx.lineTo(prevX, ctrlY + 5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(prevX + 7, ctrlY - 5);
    ctx.lineTo(prevX - 1, ctrlY);
    ctx.lineTo(prevX + 7, ctrlY + 5);
    ctx.closePath();
    ctx.fill();

    const nextX = centerX + 36;
    ctx.beginPath();
    ctx.moveTo(nextX - 7, ctrlY - 5);
    ctx.lineTo(nextX + 1, ctrlY);
    ctx.lineTo(nextX - 7, ctrlY + 5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(nextX, ctrlY - 5);
    ctx.lineTo(nextX + 8, ctrlY);
    ctx.lineTo(nextX, ctrlY + 5);
    ctx.closePath();
    ctx.fill();

    const shufX = centerX - 78;
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(shufX - 8, ctrlY - 4);
    ctx.lineTo(shufX - 3, ctrlY - 4);
    ctx.lineTo(shufX + 3, ctrlY + 4);
    ctx.lineTo(shufX + 8, ctrlY + 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(shufX - 8, ctrlY + 4);
    ctx.lineTo(shufX - 3, ctrlY + 4);
    ctx.lineTo(shufX + 3, ctrlY - 4);
    ctx.lineTo(shufX + 8, ctrlY - 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(shufX + 5.5, ctrlY - 6.5);
    ctx.lineTo(shufX + 8.5, ctrlY - 4);
    ctx.lineTo(shufX + 5.5, ctrlY - 1.5);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(shufX + 5.5, ctrlY + 1.5);
    ctx.lineTo(shufX + 8.5, ctrlY + 4);
    ctx.lineTo(shufX + 5.5, ctrlY + 6.5);
    ctx.stroke();

    const repX = centerX + 78;
    ctx.beginPath();
    ctx.arc(repX, ctrlY, 7.5, -Math.PI * 0.35, Math.PI * 1.35);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(repX + 3.5, ctrlY - 8.5);
    ctx.lineTo(repX + 6.8, ctrlY - 5.5);
    ctx.lineTo(repX + 2.8, ctrlY - 4.2);
    ctx.stroke();
  }

  return canvas.toDataURL('image/png');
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

  // 초대 링크 상태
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
  const [blockedUserIds, setBlockedUserIds] = useState([]);
  const [blockedUsersList, setBlockedUsersList] = useState([]);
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

  // 설정 모달 상태 ('main' | 'account' | 'blocked' | 'deleteConfirm')
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsView, setSettingsView] = useState('main');
  const [profileTab, setProfileTab] = useState('followers');
  const [editNicknameInput, setEditNicknameInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [unblockingUserId, setUnblockingUserId] = useState(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // 상대방 프로필 & 신고 & 차단 모달 상태
  const [selectedUserProfile, setSelectedUserProfile] = useState(null);
  const [selectedUserCounts, setSelectedUserCounts] = useState({
    followers: 0,
    following: 0,
    loading: false,
  });
  const [userModalView, setUserModalView] = useState('profile');
  const [reportCategory, setReportCategory] = useState(REPORT_CATEGORIES[0]);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [processingUserAction, setProcessingUserAction] = useState(false);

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

  // 스냅샷 모달 및 사용자 옵션 상태
  const [showSnapshotModal, setShowSnapshotModal] = useState(false);
  const [snapshotIdentityMode, setSnapshotIdentityMode] = useState('handle');
  const [snapshotIncludeDDay, setSnapshotIncludeDDay] = useState(true);
  const [snapshotIncludePrivate, setSnapshotIncludePrivate] = useState(true);
  const [snapshotPreviewUrl, setSnapshotPreviewUrl] = useState('');

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 2400);
  };

  // 초대 상태 정리 헬퍼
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

  // 프로필 목록 새로고침 헬퍼
  const refreshProfiles = async (userId) => {
    const { data: profilesData } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true });

    if (profilesData) {
      setAllProfiles(profilesData);
      const me = profilesData.find((p) => p.id === userId);
      setMyProfile(me || null);
    }
  };

  // 내가 차단한 목록 및 프로필 새로고침 헬퍼
  const refreshBlocks = async (userId) => {
    const [{ data: rawBlocks }, { data: rpcUsers, error: rpcError }] =
      await Promise.all([
        supabase
          .from('user_blocks')
          .select('blocked_id')
          .eq('blocker_id', userId),
        supabase.rpc('get_my_blocked_users'),
      ]);

    if (rawBlocks) {
      setBlockedUserIds(rawBlocks.map((row) => row.blocked_id));
    }

    if (!rpcError && Array.isArray(rpcUsers)) {
      setBlockedUsersList(rpcUsers);
    } else if (rawBlocks) {
      setBlockedUsersList(
        rawBlocks.map((row) => ({
          id: row.blocked_id,
          name: '차단된 사용자',
          handle: '',
        }))
      );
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

  // 투두 & 하루 한 곡 새로고침 헬퍼
  const refreshTodosAndSongs = async () => {
    const [{ data: todosData }, { data: songsData }] = await Promise.all([
      supabase
        .from('todos')
        .select('*')
        .order('position', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase.from('daily_songs').select('*'),
    ]);

    if (todosData) setTodos(sortTodos(todosData));
    if (songsData) setDailySongs(songsData);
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

  // 2. 로그인 시 데이터 불러오기 + 실시간 구독
  useEffect(() => {
    if (!session?.user) {
      setMyProfile(null);
      setTodos([]);
      setDailySongs([]);
      setMyDDay(null);
      setOutgoingFollows([]);
      setIncomingFollows([]);
      setBlockedUserIds([]);
      setBlockedUsersList([]);
      setSentReactions([]);
      setReceivedInteractions([]);
      return;
    }

    const userId = session.user.id;

    const fetchAllData = async () => {
      setDataLoading(true);
      try {
        await Promise.all([
          refreshProfiles(userId),
          refreshFollows(userId),
          refreshInteractions(userId),
          refreshBlocks(userId),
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
          refreshProfiles(userId);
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

    const blocksChannel = supabase
      .channel('realtime-user-blocks')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_blocks' },
        () => {
          refreshBlocks(userId);
          refreshFollows(userId);
          refreshProfiles(userId);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(todosChannel);
      supabase.removeChannel(songsChannel);
      supabase.removeChannel(followsChannel);
      supabase.removeChannel(interactionsChannel);
      supabase.removeChannel(blocksChannel);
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

  const myUserId = session?.user?.id;

  // 선택된 날짜의 내 할 일
  const myTodosForDate = useMemo(
    () =>
      sortTodos(
        todos.filter((t) => t.user_id === myUserId && t.date === selectedDate)
      ),
    [todos, myUserId, selectedDate]
  );

  // 선택된 날짜의 내 오늘의 한 곡
  const mySongForDate = useMemo(
    () =>
      dailySongs.find(
        (s) => s.user_id === myUserId && s.date === selectedDate
      ) || null,
    [dailySongs, myUserId, selectedDate]
  );

  // 스냅샷에 반영할 필터링된 할 일 목록 & 달성률(%) 계산
  const snapshotFilteredTodos = useMemo(() => {
    if (snapshotIncludePrivate) return myTodosForDate;
    return myTodosForDate.filter((t) => !t.is_private);
  }, [myTodosForDate, snapshotIncludePrivate]);

  const snapshotCompletionRate = useMemo(() => {
    if (snapshotFilteredTodos.length === 0) return 0;
    const done = snapshotFilteredTodos.filter((t) => t.is_done).length;
    return Math.round((done / snapshotFilteredTodos.length) * 100);
  }, [snapshotFilteredTodos]);

  // 스냅샷 모달이 열리거나 옵션이 바뀔 때마다 Canvas 미리보기 이미지 생성
  const regenerateSnapshotPreview = useCallback(() => {
    if (!myProfile) return;
    const { dateLabel, dayEng } = formatSnapshotDateParts(selectedDate);
    const identityText =
      snapshotIdentityMode === 'name'
        ? myProfile.name || ''
        : myProfile.handle || myProfile.name || '';
    const ddayText =
      myDDay && snapshotIncludeDDay
        ? `${myDDay.title} ${getDDayLabel(myDDay.target_date, selectedDate)}`
        : '';

    const dataUrl = renderSnapshotDataUrl({
      identityText,
      completionRate: snapshotCompletionRate,
      dateLabel,
      dayEng,
      ddayText,
      todos: snapshotFilteredTodos,
      song: mySongForDate,
    });
    setSnapshotPreviewUrl(dataUrl);
  }, [
    myProfile,
    selectedDate,
    snapshotIdentityMode,
    snapshotIncludeDDay,
    myDDay,
    snapshotCompletionRate,
    snapshotFilteredTodos,
    mySongForDate,
  ]);

  useEffect(() => {
    if (showSnapshotModal) {
      regenerateSnapshotPreview();
    }
  }, [showSnapshotModal, regenerateSnapshotPreview]);

  const handleOpenSnapshotModal = () => {
    setSnapshotIncludePrivate(true);
    setSnapshotIncludeDDay(Boolean(myDDay));
    setShowSnapshotModal(true);
  };

  const handleDownloadSnapshot = () => {
    if (!snapshotPreviewUrl) return;
    const link = document.createElement('a');
    link.href = snapshotPreviewUrl;
    link.download = `mntd_${selectedDate}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('스냅샷 이미지가 저장되었어요!');
  };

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
    setSettingsView('main');
    await supabase.auth.signOut();
    showToast('로그아웃되었습니다.');
  };

  // 설정 모달 열기
  const openSettingsModal = (initialTab = 'followers') => {
    if (!myProfile) return;
    setSettingsView('main');
    setEditNicknameInput(myProfile.name || '');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setDeleteConfirmText('');
    setProfileTab(initialTab);
    setCopiedInvite(false);
    if (session?.user?.id) {
      refreshFollows(session.user.id);
      refreshProfiles(session.user.id);
      refreshBlocks(session.user.id);
    }
    setShowSettingsModal(true);
  };

  // 닉네임 변경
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

  // 비밀번호 변경
  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPasswordInput.length < 6) {
      showToast('비밀번호는 6자 이상 입력해 주세요.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      showToast('새 비밀번호가 서로 일치하지 않아요.');
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPasswordInput,
      });

      if (error) throw error;

      setNewPasswordInput('');
      setConfirmPasswordInput('');
      showToast('비밀번호가 안전하게 변경되었어요.');
    } catch (err) {
      showToast('비밀번호 변경에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setSavingPassword(false);
    }
  };

  // 회원탈퇴 처리
  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (deleteConfirmText.trim() !== '탈퇴하기' || deletingAccount) return;

    setDeletingAccount(true);
    try {
      const { error } = await supabase.rpc('delete_my_account');
      if (error) throw error;

      setShowSettingsModal(false);
      setSettingsView('main');
      setDeleteConfirmText('');
      clearPendingInvite();
      await supabase.auth.signOut();
      setSession(null);
      showToast('회원탈퇴가 완료되었습니다.');
    } catch (err) {
      showToast('회원탈퇴에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setDeletingAccount(false);
    }
  };

  // 차단 해제 처리
  const handleUnblockUser = async (blockedUser) => {
    if (!myUserId || !blockedUser || unblockingUserId) return;
    setUnblockingUserId(blockedUser.id);

    try {
      const { error } = await supabase
        .from('user_blocks')
        .delete()
        .eq('blocker_id', myUserId)
        .eq('blocked_id', blockedUser.id);

      if (error) throw error;

      setBlockedUserIds((prev) => prev.filter((id) => id !== blockedUser.id));
      setBlockedUsersList((prev) =>
        prev.filter((item) => item.id !== blockedUser.id)
      );
      await Promise.all([refreshProfiles(myUserId), refreshTodosAndSongs()]);
      showToast(`${blockedUser.name}님의 차단을 해제했어요.`);
    } catch (err) {
      showToast('차단 해제에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setUnblockingUserId(null);
    }
  };

  // 상대방 프로필 모달 열기
  const openUserProfileModal = async (targetUser) => {
    if (!targetUser || targetUser.id === session?.user?.id) return;
    setShowSettingsModal(false);
    setShowFriendModal(false);
    setSelectedUserProfile(targetUser);
    setUserModalView('profile');
    setReportCategory(REPORT_CATEGORIES[0]);
    setReportReason('');
    setSelectedUserCounts({ followers: 0, following: 0, loading: true });

    try {
      const { data, error } = await supabase.rpc('get_user_follow_counts', {
        target_user_id: targetUser.id,
      });
      if (!error && data) {
        setSelectedUserCounts({
          followers: data.followers_count ?? 0,
          following: data.following_count ?? 0,
          loading: false,
        });
      } else {
        setSelectedUserCounts((prev) => ({ ...prev, loading: false }));
      }
    } catch {
      setSelectedUserCounts((prev) => ({ ...prev, loading: false }));
    }
  };

  // 상대방 프로필 모달에서 언팔로우
  const handleUnfollowTargetUser = async () => {
    if (!selectedUserProfile || !myUserId || processingUserAction) return;
    const targetId = selectedUserProfile.id;
    setProcessingUserAction(true);

    try {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', myUserId)
        .eq('following_id', targetId);

      if (error) throw error;

      setOutgoingFollows((prev) =>
        prev.filter((f) => f.following_id !== targetId)
      );
      setSelectedUserCounts((prev) => ({
        ...prev,
        followers: Math.max(0, prev.followers - 1),
      }));
      showToast(`${selectedUserProfile.name}님을 언팔로우했어요.`);
    } catch (err) {
      showToast('언팔로우에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setProcessingUserAction(false);
    }
  };

  // 상대방 프로필 모달에서 팔로워 삭제
  const handleRemoveFollowerUser = async () => {
    if (!selectedUserProfile || !myUserId || processingUserAction) return;
    const targetId = selectedUserProfile.id;
    setProcessingUserAction(true);

    try {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', targetId)
        .eq('following_id', myUserId);

      if (error) throw error;

      setIncomingFollows((prev) =>
        prev.filter((f) => f.follower_id !== targetId)
      );
      setSelectedUserCounts((prev) => ({
        ...prev,
        following: Math.max(0, prev.following - 1),
      }));
      showToast(`${selectedUserProfile.name}님을 팔로워에서 삭제했어요.`);
    } catch (err) {
      showToast('팔로워 삭제에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setProcessingUserAction(false);
    }
  };

  // 상대방 신고 제출
  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!selectedUserProfile || !myUserId || submittingReport) return;

    const trimmedReason = reportReason.trim();
    if (reportCategory === '기타 (직접 입력)' && !trimmedReason) {
      showToast('신고 사유를 입력해 주세요.');
      return;
    }

    setSubmittingReport(true);
    try {
      const { error } = await supabase.from('user_reports').insert({
        reporter_id: myUserId,
        reported_id: selectedUserProfile.id,
        reported_name_snapshot: selectedUserProfile.name || null,
        reported_handle_snapshot: selectedUserProfile.handle || null,
        category: reportCategory,
        reason: trimmedReason || reportCategory,
      });

      if (error) throw error;

      setUserModalView('profile');
      setReportReason('');
      showToast('신고가 접수되었어요. 검토 후 조치할게요.');
    } catch (err) {
      showToast('신고 접수에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setSubmittingReport(false);
    }
  };

  // 상대방 차단하기
  const handleBlockTargetUser = async () => {
    if (!selectedUserProfile || !myUserId || processingUserAction) return;
    const target = selectedUserProfile;
    setProcessingUserAction(true);

    try {
      const { error: blockError } = await supabase.from('user_blocks').upsert(
        {
          blocker_id: myUserId,
          blocked_id: target.id,
        },
        { onConflict: 'blocker_id,blocked_id' }
      );

      if (blockError) throw blockError;

      setBlockedUserIds((prev) =>
        prev.includes(target.id) ? prev : [...prev, target.id]
      );
      setBlockedUsersList((prev) =>
        prev.some((u) => u.id === target.id)
          ? prev
          : [
              {
                id: target.id,
                name: target.name,
                handle: target.handle,
                blocked_at: new Date().toISOString(),
              },
              ...prev,
            ]
      );
      setOutgoingFollows((prev) =>
        prev.filter((f) => f.following_id !== target.id)
      );
      setIncomingFollows((prev) =>
        prev.filter((f) => f.follower_id !== target.id)
      );
      setAllProfiles((prev) => prev.filter((p) => p.id !== target.id));
      setTodos((prev) => prev.filter((t) => t.user_id !== target.id));
      setDailySongs((prev) => prev.filter((s) => s.user_id !== target.id));
      setSelectedUserProfile(null);
      setUserModalView('profile');
      showToast(`${target.name}님을 차단했어요.`);
    } catch (err) {
      showToast('차단 처리에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setProcessingUserAction(false);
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

    if (blockedUserIds.includes(inviterProfile.id)) {
      clearPendingInvite();
      showToast('차단된 사용자와는 연결할 수 없어요.');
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

      setMyDDay(data);
      setShowDDayModal(false);
      showToast('디데이가 설정되었어요.');
    } catch (err) {
      showToast('디데이 저장에 실패했어요: ' + (err.message || '오류 발생'));
    } finally {
      setSavingDDay(false);
    }
  };

  const handleDeleteDDay = async () => {
    if (!myDDay || !myUserId) return;
    setSavingDDay(true);
    try {
      const { error } = await supabase
        .from('d_days')
        .delete()
        .eq('user_id', myUserId);

      if (error) throw error;

      setMyDDay(null);
      setShowDDayModal(false);
      showToast('디데이가 삭제되었어요.');
    } catch (err) {
      showToast('디데이 삭제에 실패했어요.');
    } finally {
      setSavingDDay(false);
    }
  };

  // 오늘의 한 곡 선택/저장
  const handleSelectSong = async (track) => {
    if (!myUserId) return;
    setSavingSong(true);

    const payload = {
      user_id: myUserId,
      date: selectedDate,
      track_id: String(track.trackId),
      track_name: track.trackName,
      artist_name: track.artistName,
      artwork_url: (track.artworkUrl100 || track.artworkUrl60 || '').replace(
        '100x100bb',
        '200x200bb'
      ),
      preview_url: track.previewUrl || null,
    };

    try {
      const { data, error } = await supabase
        .from('daily_songs')
        .upsert(payload, { onConflict: 'user_id,date' })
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
      showToast(`'${track.trackName}' 곡이 등록되었어요.`);
    } catch (err) {
      showToast('곡 저장에 실패했어요: ' + (err.message || 'DB 설정 확인'));
    } finally {
      setSavingSong(false);
    }
  };

  // 오늘의 한 곡 삭제
  const handleDeleteSong = async () => {
    if (!mySongForDate) return;
    const targetId = mySongForDate.id;

    setDailySongs((prev) => prev.filter((s) => s.id !== targetId));
    const { error } = await supabase
      .from('daily_songs')
      .delete()
      .eq('id', targetId);

    if (error) {
      showToast('곡 삭제에 실패했어요.');
    } else {
      showToast('오늘의 한 곡이 삭제되었어요.');
    }
  };

  // 할 일 추가
  const handleAddTodo = async (e) => {
    e.preventDefault();
    const trimmed = newTodoText.trim();
    if (!trimmed || !myUserId) return;

    setNewTodoText('');

    const maxPos =
      myTodosForDate.length > 0
        ? Math.max(...myTodosForDate.map((t) => t.position ?? 0))
        : -1;
    const nextPosition = maxPos + 1;

    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: myUserId,
        date: selectedDate,
        title: trimmed,
        is_done: false,
        is_private: false,
        position: nextPosition,
      })
      .select()
      .single();

    if (error) {
      showToast('할 일 추가 실패: ' + error.message);
      return;
    }

    if (data) {
      setTodos((prev) =>
        prev.some((t) => t.id === data.id) ? prev : sortTodos([...prev, data])
      );
    }
  };

  // 할 일 완료 체크 토글
  const handleToggleTodo = async (todo) => {
    if (editingTodoId === todo.id) return;
    const nextDone = !todo.is_done;
    setTodos((prev) =>
      prev.map((t) => (t.id === todo.id ? { ...t, is_done: nextDone } : t))
    );

    const { error } = await supabase
      .from('todos')
      .update({ is_done: nextDone })
      .eq('id', todo.id);

    if (error) {
      showToast('상태 변경 실패');
    }
  };

  // 수정 시작 / 저장 / 취소
  const startEditingTodo = (todo) => {
    setOpenMenuId(null);
    setEditingTodoId(todo.id);
    setEditingText(todo.title);
  };

  const cancelEditingTodo = () => {
    setEditingTodoId(null);
    setEditingText('');
  };

  const handleSaveEditTodo = async (todo) => {
    const trimmed = editingText.trim();
    if (!trimmed) {
      cancelEditingTodo();
      return;
    }
    if (trimmed === todo.title) {
      cancelEditingTodo();
      return;
    }

    setTodos((prev) =>
      prev.map((t) => (t.id === todo.id ? { ...t, title: trimmed } : t))
    );
    setEditingTodoId(null);
    setEditingText('');

    const { error } = await supabase
      .from('todos')
      .update({ title: trimmed })
      .eq('id', todo.id);

    if (error) {
      showToast('수정에 실패했어요.');
    } else {
      showToast('할 일이 수정되었어요.');
    }
  };

  // 드래그 앤 드롭 순서 변경 처리
  const handleDragStart = (e, todoId) => {
    if (editingTodoId) {
      e.preventDefault();
      return;
    }
    setDraggedTodoId(todoId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', todoId);
  };

  const handleDragOver = (e, targetTodoId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedTodoId && draggedTodoId !== targetTodoId) {
      setDragOverTodoId(targetTodoId);
    }
  };

  const handleDrop = async (e, targetTodoId) => {
    e.preventDefault();
    const sourceId = draggedTodoId || e.dataTransfer.getData('text/plain');
    setDraggedTodoId(null);
    setDragOverTodoId(null);

    if (!sourceId || sourceId === targetTodoId) return;

    const currentList = [...myTodosForDate];
    const fromIndex = currentList.findIndex((t) => t.id === sourceId);
    const toIndex = currentList.findIndex((t) => t.id === targetTodoId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [movedItem] = currentList.splice(fromIndex, 1);
    currentList.splice(toIndex, 0, movedItem);

    const reorderedWithPos = currentList.map((item, idx) => ({
      ...item,
      position: idx,
    }));

    setTodos((prev) => {
      const posMap = new Map(reorderedWithPos.map((t) => [t.id, t.position]));
      return sortTodos(
        prev.map((t) =>
          posMap.has(t.id) ? { ...t, position: posMap.get(t.id) } : t
        )
      );
    });

    try {
      await Promise.all(
        reorderedWithPos.map((item) =>
          supabase
            .from('todos')
            .update({ position: item.position })
            .eq('id', item.id)
        )
      );
    } catch {
      showToast('순서 저장 중 오류가 발생했어요.');
    }
  };

  const handleDragEnd = () => {
    setDraggedTodoId(null);
    setDragOverTodoId(null);
  };

  // 나만 보기(비공개) 토글
  const handleTogglePrivacy = async (todo) => {
    setOpenMenuId(null);
    const nextPrivate = !todo.is_private;
    setTodos((prev) =>
      prev.map((t) => (t.id === todo.id ? { ...t, is_private: nextPrivate } : t))
    );

    const { error } = await supabase
      .from('todos')
      .update({ is_private: nextPrivate })
      .eq('id', todo.id);

    if (!error) {
      showToast(nextPrivate ? '나만 보기로 전환했어요.' : '친구에게 공개했어요.');
    }
  };

  // 할 일 삭제
  const handleDeleteTodo = async (id) => {
    setOpenMenuId(null);
    setTodos((prev) => prev.filter((t) => t.id !== id));
    await supabase.from('todos').delete().eq('id', id);
    showToast('할 일이 삭제되었어요.');
  };

  // 할 일 다른 날짜로 복사 / 이동
  const handleCopyTodoToDate = async (todo, targetDate, isMove = false) => {
    if (!myUserId) return;

    const targetTodos = todos.filter(
      (t) => t.user_id === myUserId && t.date === targetDate
    );
    const nextPosition =
      targetTodos.length > 0
        ? Math.max(...targetTodos.map((t) => t.position ?? 0)) + 1
        : 0;

    if (isMove) {
      setTodos((prev) =>
        sortTodos(
          prev.map((t) =>
            t.id === todo.id
              ? { ...t, date: targetDate, position: nextPosition }
              : t
          )
        )
      );
      await supabase
        .from('todos')
        .update({ date: targetDate, position: nextPosition })
        .eq('id', todo.id);
      showToast(`${formatKoreanDate(targetDate)}로 이동했어요.`);
    } else {
      const { data } = await supabase
        .from('todos')
        .insert({
          user_id: myUserId,
          date: targetDate,
          title: todo.title,
          is_done: false,
          is_private: todo.is_private,
          position: nextPosition,
        })
        .select()
        .single();

      if (data) {
        setTodos((prev) =>
          prev.some((t) => t.id === data.id) ? prev : sortTodos([...prev, data])
        );
      }
      showToast(`${formatKoreanDate(targetDate)}에 복사했어요.`);
    }
    setOpenMenuId(null);
    setCopyModalTodo(null);
  };

  // 친구 할 일 내 투두로 복사하기 (함께 모드)
  const handleCopyFriendTodoToMine = async (friendTodo, friendProfile) => {
    if (!myUserId) return;
    setOpenTogetherMenuId(null);

    const maxPos =
      myTodosForDate.length > 0
        ? Math.max(...myTodosForDate.map((t) => t.position ?? 0))
        : -1;
    const nextPosition = maxPos + 1;

    try {
      const { data, error } = await supabase
        .from('todos')
        .insert({
          user_id: myUserId,
          date: selectedDate,
          title: friendTodo.title,
          is_done: false,
          is_private: false,
          position: nextPosition,
        })
        .select()
        .single();

      if (error) throw error;

      if (data) {
        setTodos((prev) =>
          prev.some((t) => t.id === data.id) ? prev : sortTodos([...prev, data])
        );
      }

      if (friendProfile && friendProfile.id !== myUserId) {
        await supabase.from('todo_interactions').insert({
          sender_id: myUserId,
          receiver_id: friendProfile.id,
          todo_id: friendTodo.id,
          todo_title_snapshot: friendTodo.title,
          type: 'copy',
          emoji: null,
          is_read: false,
        });
      }

      showToast(`${formatKoreanDate(selectedDate)} 내 할 일에 복사했어요.`);
    } catch (err) {
      showToast('할 일 복사에 실패했어요: ' + (err.message || '오류 발생'));
    }
  };

  // 친구 할 일에 이모티콘 반응 보내기 / 변경 / 취소 (함께 모드)
  const handleReactToFriendTodo = async (friendTodo, friendProfile, emoji) => {
    if (!myUserId || !friendProfile) return;
    setOpenTogetherMenuId(null);

    const existing = sentReactions.find((r) => r.todo_id === friendTodo.id);

    try {
      if (existing && existing.emoji === emoji) {
        setSentReactions((prev) => prev.filter((r) => r.id !== existing.id));
        const { error } = await supabase
          .from('todo_interactions')
          .delete()
          .eq('id', existing.id);
        if (error) throw error;
        showToast('반응을 취소했어요.');
      } else if (existing) {
        setSentReactions((prev) =>
          prev.map((r) =>
            r.id === existing.id ? { ...r, emoji, is_read: false } : r
          )
        );
        const { error } = await supabase
          .from('todo_interactions')
          .update({
            emoji,
            is_read: false,
            todo_title_snapshot: friendTodo.title,
            created_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
        if (error) throw error;
        showToast(`${emoji} 반응을 남겼어요.`);
      } else {
        const tempId = `temp-${Date.now()}`;
        const optimistic = {
          id: tempId,
          sender_id: myUserId,
          receiver_id: friendProfile.id,
          todo_id: friendTodo.id,
          todo_title_snapshot: friendTodo.title,
          type: 'reaction',
          emoji,
          is_read: false,
        };
        setSentReactions((prev) => [...prev, optimistic]);

        const { data, error } = await supabase
          .from('todo_interactions')
          .insert({
            sender_id: myUserId,
            receiver_id: friendProfile.id,
            todo_id: friendTodo.id,
            todo_title_snapshot: friendTodo.title,
            type: 'reaction',
            emoji,
            is_read: false,
          })
          .select()
          .single();

        if (error) throw error;
        if (data) {
          setSentReactions((prev) =>
            prev.map((r) => (r.id === tempId ? data : r))
          );
        }
        showToast(`${emoji} 반응을 남겼어요.`);
      }
    } catch (err) {
      showToast('반응 전송에 실패했어요: ' + (err.message || '오류 발생'));
      refreshInteractions(myUserId);
    }
  };

  // 팔로우 신청 보내기
  const handleSendFollowRequest = async (targetUser) => {
    if (!myUserId) return;
    if (blockedUserIds.includes(targetUser.id)) {
      showToast('차단된 사용자에게는 팔로우 신청을 보낼 수 없어요.');
      return;
    }

    const { error } = await supabase.from('follows').insert({
      follower_id: myUserId,
      following_id: targetUser.id,
      status: 'pending',
      is_read: false,
    });

    if (error) {
      showToast('이미 요청했거나 오류가 발생했습니다.');
      return;
    }

    await refreshFollows(myUserId);
    showToast(`${targetUser.name}님에게 팔로우 신청을 보냈어요.`);
  };

  // 팔로우 신청 수락
  const handleAcceptFollow = async (followerId) => {
    if (!myUserId) return;

    const { error } = await supabase
      .from('follows')
      .update({ status: 'accepted', is_read: false })
      .eq('follower_id', followerId)
      .eq('following_id', myUserId);

    if (error) {
      showToast('수락 처리 중 오류가 발생했습니다.');
      return;
    }

    await Promise.all([
      refreshFollows(myUserId),
      refreshProfiles(myUserId),
      refreshTodosAndSongs(),
    ]);
    showToast('팔로우 신청을 수락했어요!');
  };

  // 팔로우 신청 거절
  const handleRejectFollow = async (followerId) => {
    if (!myUserId) return;

    await supabase
      .from('follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('following_id', myUserId);

    await refreshFollows(myUserId);
    showToast('팔로우 신청을 거절했어요.');
  };

  // 수락 알림 확인 (읽음 처리)
  const handleDismissAcceptedAlert = async (followingId) => {
    if (!myUserId) return;

    await supabase
      .from('follows')
      .update({ is_read: true })
      .eq('follower_id', myUserId)
      .eq('following_id', followingId);

    setOutgoingFollows((prev) =>
      prev.map((f) =>
        f.following_id === followingId ? { ...f, is_read: true } : f
      )
    );
  };

  // 친구 할 일 반응/복사 알림 읽음 처리
  const handleDismissInteractionAlert = async (interactionId) => {
    if (!myUserId) return;

    setReceivedInteractions((prev) =>
      prev.filter((item) => item.id !== interactionId)
    );

    await supabase
      .from('todo_interactions')
      .update({ is_read: true })
      .eq('id', interactionId);
  };

  // 차단 목록 제외 후 계산
  const visibleProfiles = useMemo(
    () => allProfiles.filter((p) => !blockedUserIds.includes(p.id)),
    [allProfiles, blockedUserIds]
  );

  // 알림 목록 계산
  const pendingRequests = useMemo(
    () =>
      incomingFollows
        .filter(
          (f) => f.status === 'pending' && !blockedUserIds.includes(f.follower_id)
        )
        .map((f) => ({
          ...f,
          user: visibleProfiles.find((p) => p.id === f.follower_id),
        }))
        .filter((item) => item.user),
    [incomingFollows, visibleProfiles, blockedUserIds]
  );

  const unreadAcceptedAlerts = useMemo(
    () =>
      outgoingFollows
        .filter(
          (f) =>
            f.status === 'accepted' &&
            !f.is_read &&
            !blockedUserIds.includes(f.following_id)
        )
        .map((f) => ({
          ...f,
          user: visibleProfiles.find((p) => p.id === f.following_id),
        }))
        .filter((item) => item.user),
    [outgoingFollows, visibleProfiles, blockedUserIds]
  );

  const unreadTodoInteractionAlerts = useMemo(
    () =>
      receivedInteractions
        .filter((item) => !blockedUserIds.includes(item.sender_id))
        .map((item) => ({
          ...item,
          sender: visibleProfiles.find((p) => p.id === item.sender_id),
        }))
        .filter((item) => item.sender),
    [receivedInteractions, visibleProfiles, blockedUserIds]
  );

  const totalNotificationCount =
    pendingRequests.length +
    unreadAcceptedAlerts.length +
    unreadTodoInteractionAlerts.length;

  // 나를 팔로우하는 사람 목록 (팔로워)
  const followerUsers = useMemo(() => {
    const followerIds = incomingFollows
      .filter(
        (f) =>
          f.status === 'accepted' && !blockedUserIds.includes(f.follower_id)
      )
      .map((f) => f.follower_id);
    return visibleProfiles.filter((p) => followerIds.includes(p.id));
  }, [incomingFollows, visibleProfiles, blockedUserIds]);

  // 내가 팔로우하는 사람 목록 (팔로잉)
  const followingUsers = useMemo(() => {
    const acceptedIds = outgoingFollows
      .filter(
        (f) =>
          f.status === 'accepted' && !blockedUserIds.includes(f.following_id)
      )
      .map((f) => f.following_id);
    return visibleProfiles.filter((p) => acceptedIds.includes(p.id));
  }, [outgoingFollows, visibleProfiles, blockedUserIds]);

  // 선택한 상대방의 현재 팔로우 관계 상태 계산
  const selectedUserRelationship = useMemo(() => {
    if (!selectedUserProfile) {
      return { isFollowing: false, isPending: false, isFollower: false };
    }
    const targetId = selectedUserProfile.id;
    const outRel = outgoingFollows.find((f) => f.following_id === targetId);
    const inRel = incomingFollows.find(
      (f) => f.follower_id === targetId && f.status === 'accepted'
    );
    return {
      isFollowing: outRel?.status === 'accepted',
      isPending: outRel?.status === 'pending',
      isFollower: Boolean(inRel),
    };
  }, [selectedUserProfile, outgoingFollows, incomingFollows]);

  // 친구 검색 모달 리스트 (차단한 사용자 제외)
  const discoverableUsers = useMemo(() => {
    const query = friendSearchQuery.trim().toLowerCase();
    return visibleProfiles
      .filter((p) => p.id !== myUserId)
      .filter(
        (p) =>
          !query ||
          p.name?.toLowerCase().includes(query) ||
          p.handle?.toLowerCase().includes(query)
      );
  }, [visibleProfiles, myUserId, friendSearchQuery]);

  // 월간 캘린더 날짜 배열 생성
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(formatDateKey(new Date(year, month, day)));
    }
    return cells;
  }, [currentMonth]);

  const completedCount = myTodosForDate.filter((t) => t.is_done).length;
  const totalCount = myTodosForDate.length;

  // 초대 링크 배너 컴포넌트
  const renderInviteBanner = (isAuthScreen = false) => {
    if (!pendingInviteCode) return null;

    if (isAuthScreen) {
      return (
        <div className="mb-5 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-zinc-900 text-white flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-zinc-900 truncate">
                @{pendingInviteCode}님의 초대 링크로 접속했어요
              </p>
              <p className="text-[11px] text-zinc-500">
                로그인 또는 회원가입 후 친구 신청을 보낼 수 있어요
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearPendingInvite}
            className="p-1 text-zinc-400 hover:text-zinc-700 shrink-0"
            title="초대 닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    if (inviterProfile && inviterProfile.id === myUserId) {
      return null;
    }

    const existingOut = inviterProfile
      ? outgoingFollows.find((f) => f.following_id === inviterProfile.id)
      : null;

    return (
      <div className="mb-5 p-3.5 rounded-2xl bg-zinc-900 text-white flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-zinc-800 border border-zinc-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
            {inviterProfile ? (
              inviterProfile.name?.[0] || '@'
            ) : (
              <Link2 className="w-3.5 h-3.5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold truncate">
              {inviterProfile
                ? `${inviterProfile.name} (${inviterProfile.handle})님의 초대`
                : `@${pendingInviteCode}님의 초대 링크`}
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {inviterProfile
                ? existingOut?.status === 'accepted'
                  ? '이미 서로 팔로우 중입니다'
                  : existingOut?.status === 'pending'
                  ? '팔로우 수락을 기다리고 있어요'
                  : '수락하면 팔로우 신청을 바로 보냅니다'
                : '초대한 사용자를 찾을 수 없습니다'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {inviterProfile && !existingOut && (
            <button
              type="button"
              onClick={handleAcceptInvite}
              disabled={acceptingInvite}
              className="px-3 py-1.5 rounded-lg bg-white text-zinc-900 text-[11px] font-semibold hover:bg-zinc-100 transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              {acceptingInvite ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <UserPlus className="w-3 h-3" />
              )}
              팔로우 신청
            </button>
          )}
          <button
            type="button"
            onClick={clearPendingInvite}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            title="닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  // 초기 세션 로딩 화면
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  // 비로그인 시 로그인 / 회원가입 화면
  if (!session) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center px-4">
        <div className="w-full max-w-[380px] bg-white rounded-3xl border border-zinc-200/80 p-7 shadow-sm">
          {renderInviteBanner(true)}

          <div className="flex items-center gap-2 mb-6">
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
            <span className="text-base font-bold tracking-tight text-zinc-900">
              mntd
            </span>
          </div>

          <h1 className="text-xl font-bold text-zinc-900 mb-1">
            {isSignUp ? '계정 만들기' : '다시 오신 걸 환영해요'}
          </h1>
          <p className="text-xs text-zinc-400 mb-6">
            {isSignUp
              ? '이메일로 가입하고 친구들과 하루를 공유하세요.'
              : '로그인하고 오늘의 할 일을 기록하세요.'}
          </p>

          <form onSubmit={handleAuth} className="space-y-3">
            {isSignUp && (
              <div>
                <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                  닉네임
                </label>
                <input
                  type="text"
                  required
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="예: 민수"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                이메일
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                비밀번호 (6자 이상)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 mt-2 rounded-xl bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 transition-colors disabled:opacity-50"
            >
              {authSubmitting
                ? '처리 중...'
                : isSignUp
                ? '회원가입'
                : '로그인'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-zinc-100 text-center">
            <button
              onClick={() => setIsSignUp(!isSignUp)}
              className="text-xs text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              {isSignUp
                ? '이미 계정이 있으신가요? 로그인'
                : '처음이신가요? 이메일로 회원가입'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-[#F5F5F7] text-zinc-900 flex justify-center py-4 px-3 sm:py-8"
      onClick={() => {
        setOpenMenuId(null);
        setOpenTogetherMenuId(null);
      }}
    >
      {/* 모바일 앱 컨테이너 */}
      <div className="w-full max-w-[440px] bg-white rounded-3xl shadow-sm border border-zinc-200/80 flex flex-col overflow-hidden relative">
        {/* 상단 헤더 */}
        <header className="px-6 pt-6 pb-4 border-b border-zinc-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
            <span className="text-base font-bold tracking-tight">mntd</span>
            {myProfile && (
              <span className="text-xs text-zinc-400 font-normal ml-1">
                {myProfile.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* 내 할 일 / 함께 보기 탭 전환 */}
            <div className="bg-zinc-100 p-1 rounded-xl flex items-center text-xs font-medium">
              <button
                onClick={() => setViewMode('mine')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  viewMode === 'mine'
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                내 할 일
              </button>
              <button
                onClick={() => setViewMode('together')}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
                  viewMode === 'together'
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                함께
              </button>
            </div>

            {/* 알림 버튼 */}
            <button
              onClick={() => setShowNotificationModal(true)}
              className="relative p-2 rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-50 transition-colors"
              title="알림"
            >
              <Bell className="w-4 h-4" />
              {totalNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-zinc-900 text-white text-[10px] font-bold flex items-center justify-center">
                  {totalNotificationCount}
                </span>
              )}
            </button>

            {/* 친구 추가 버튼 */}
            <button
              onClick={() => setShowFriendModal(true)}
              className="p-2 rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-50 transition-colors"
              title="친구 찾기"
            >
              <UserPlus className="w-4 h-4" />
            </button>

            {/* 설정 버튼 */}
            <button
              onClick={() => openSettingsModal('followers')}
              className="p-2 rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-50 transition-colors"
              title="설정"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* 미니 월간 캘린더 */}
        <section className="px-6 pt-5 pb-4 border-b border-zinc-100">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold tracking-tight">
              {currentMonth.getFullYear()}년 {currentMonth.getMonth() + 1}월
            </h2>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  const now = new Date();
                  setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(todayStr);
                }}
                className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 px-2 py-1 rounded-md hover:bg-zinc-100 transition-colors"
              >
                오늘
              </button>
              <button
                onClick={() =>
                  setCurrentMonth(
                    new Date(
                      currentMonth.getFullYear(),
                      currentMonth.getMonth() - 1,
                      1
                    )
                  )
                }
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-500"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() =>
                  setCurrentMonth(
                    new Date(
                      currentMonth.getFullYear(),
                      currentMonth.getMonth() + 1,
                      1
                    )
                  )
                }
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-500"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 text-center mb-2">
            {['일', '월', '화', '수', '목', '금', '토'].map((day) => (
              <span
                key={day}
                className="text-[11px] font-medium text-zinc-400"
              >
                {day}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1 text-center">
            {calendarDays.map((dateStr, idx) => {
              if (!dateStr) return <div key={`empty-${idx}`} className="h-9" />;

              const isSelected = dateStr === selectedDate;
              const isToday = dateStr === todayStr;
              const dayNumber = Number(dateStr.split('-')[2]);

              const dayTodos = todos.filter(
                (t) => t.user_id === myUserId && t.date === dateStr
              );
              const hasTodos = dayTodos.length > 0;
              const allDone =
                hasTodos && dayTodos.every((t) => t.is_done);

              return (
                <button
                  key={dateStr}
                  onClick={() => setSelectedDate(dateStr)}
                  className="h-9 flex flex-col items-center justify-center relative group"
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs transition-all ${
                      isSelected
                        ? 'bg-zinc-900 text-white font-semibold'
                        : isToday
                        ? 'bg-zinc-100 text-zinc-900 font-semibold'
                        : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    {dayNumber}
                  </span>
                  <span
                    className={`w-1 h-1 rounded-full mt-0.5 ${
                      hasTodos
                        ? allDone
                          ? 'bg-zinc-900'
                          : 'bg-zinc-300'
                        : 'bg-transparent'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </section>

        {/* 메인 콘텐츠 영역 */}
        <main className="flex-1 px-6 py-5 overflow-y-auto">
          {renderInviteBanner(false)}

          {dataLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
            </div>
          ) : viewMode === 'mine' ? (
            /* ================= 내 할 일 뷰 ================= */
            <div>
              {/* 날짜 + 스냅샷 버튼 + 디데이 한 줄 헤더 */}
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-lg font-bold tracking-tight">
                      {formatKoreanDate(selectedDate)}
                    </h1>
                    <button
                      type="button"
                      onClick={handleOpenSnapshotModal}
                      className="p-1.5 rounded-lg border border-zinc-200 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 transition-colors"
                      title="오늘의 투두 스냅샷 이미지 저장"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {totalCount === 0
                      ? '등록된 할 일이 없습니다'
                      : `${totalCount}개 중 ${completedCount}개 완료`}
                  </p>
                </div>

                {/* 우측 디데이 배지 / 설정 버튼 */}
                <div className="shrink-0 pt-0.5">
                  {myDDay ? (
                    <button
                      type="button"
                      onClick={openDDayModal}
                      className="group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-50 hover:bg-zinc-100 border border-zinc-200/80 transition-colors text-right"
                      title="디데이 수정 또는 삭제"
                    >
                      <span className="text-[11px] font-medium text-zinc-600 max-w-[105px] truncate">
                        {myDDay.title}
                      </span>
                      <span className="text-[11px] font-bold text-zinc-900">
                        {getDDayLabel(myDDay.target_date, selectedDate)}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={openDDayModal}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 transition-colors"
                      title="디데이 설정"
                    >
                      <Plus className="w-3 h-3" />
                      D-Day
                    </button>
                  )}
                </div>
              </div>

              {/* 오늘의 한 곡 위젯 */}
              <div className="mb-5">
                {mySongForDate ? (
                  <div className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200/70">
                    <button
                      type="button"
                      onClick={() => {
                        setSongQuery('');
                        setSongResults([]);
                        setShowSongModal(true);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                      title="클릭하여 오늘의 한 곡 변경"
                    >
                      {mySongForDate.artwork_url ? (
                        <img
                          src={mySongForDate.artwork_url}
                          alt={mySongForDate.track_name}
                          className="w-8 h-8 rounded-lg object-cover border border-zinc-200 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-zinc-200 flex items-center justify-center shrink-0">
                          <Music className="w-3.5 h-3.5 text-zinc-600" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <Music className="w-3 h-3 text-zinc-400 shrink-0" />
                          <p className="text-xs font-semibold text-zinc-900 truncate group-hover:underline">
                            {mySongForDate.track_name}
                          </p>
                        </div>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {mySongForDate.artist_name}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={handleDeleteSong}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/60 transition-colors shrink-0"
                      title="오늘의 한 곡 삭제"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSongQuery('');
                      setSongResults([]);
                      setShowSongModal(true);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-dashed border-zinc-200 text-zinc-400 hover:text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50/70 transition-all text-xs"
                  >
                    <span className="flex items-center gap-2">
                      <Music className="w-3.5 h-3.5" />
                      오늘의 한 곡 추가하기
                    </span>
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* 할 일 추가 입력창 */}
              <form onSubmit={handleAddTodo} className="mb-5">
                <div className="flex items-center gap-2 border-b border-zinc-200 pb-2 focus-within:border-zinc-900 transition-colors">
                  <Plus className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    type="text"
                    value={newTodoText}
                    onChange={(e) => setNewTodoText(e.target.value)}
                    placeholder="할 일을 입력하고 Enter..."
                    className="w-full text-sm bg-transparent placeholder:text-zinc-400 focus:outline-none"
                  />
                  {newTodoText.trim() && (
                    <button
                      type="submit"
                      className="text-xs font-medium bg-zinc-900 text-white px-2.5 py-1 rounded-lg shrink-0"
                    >
                      추가
                    </button>
                  )}
                </div>
              </form>

              {/* 할 일 리스트 */}
              <ul className="space-y-1">
                {myTodosForDate.map((todo) => {
                  const isEditing = editingTodoId === todo.id;
                  const isDragged = draggedTodoId === todo.id;
                  const isDragOver = dragOverTodoId === todo.id;

                  return (
                    <li
                      key={todo.id}
                      draggable={!isEditing}
                      onDragStart={(e) => handleDragStart(e, todo.id)}
                      onDragOver={(e) => handleDragOver(e, todo.id)}
                      onDrop={(e) => handleDrop(e, todo.id)}
                      onDragEnd={handleDragEnd}
                      className={`group flex items-center justify-between py-2.5 px-2 -mx-2 rounded-xl transition-all relative ${
                        isDragged
                          ? 'opacity-40 bg-zinc-100'
                          : isDragOver
                          ? 'border-t-2 border-zinc-900 bg-zinc-50'
                          : 'hover:bg-zinc-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        {!isEditing && (
                          <span
                            className="cursor-grab active:cursor-grabbing text-zinc-300 hover:text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                            title="드래그하여 순서 변경"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => handleToggleTodo(todo)}
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                            todo.is_done
                              ? 'bg-zinc-900 border-zinc-900 text-white'
                              : 'border-zinc-300 hover:border-zinc-500 bg-white'
                          }`}
                        >
                          {todo.is_done && (
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          )}
                        </button>

                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1 min-w-0">
                            <input
                              type="text"
                              autoFocus
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveEditTodo(todo);
                                } else if (e.key === 'Escape') {
                                  cancelEditingTodo();
                                }
                              }}
                              className="w-full text-sm bg-white border border-zinc-300 rounded-lg px-2 py-1 focus:outline-none focus:border-zinc-900"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditTodo(todo)}
                              className="p-1 rounded-md bg-zinc-900 text-white hover:bg-zinc-800 shrink-0"
                              title="저장"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditingTodo}
                              className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 shrink-0"
                              title="취소"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span
                              onClick={() => handleToggleTodo(todo)}
                              className={`text-sm cursor-pointer truncate select-none ${
                                todo.is_done
                                  ? 'line-through text-zinc-400'
                                  : 'text-zinc-800'
                              }`}
                            >
                              {todo.title}
                            </span>

                            {todo.is_private && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-400 bg-zinc-100 px-1.5 py-0.5 rounded-md shrink-0"
                                title="함께 보기에서 친구에게 보이지 않습니다"
                              >
                                <Lock className="w-2.5 h-2.5" />
                                나만
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      {/* 개별 할 일 옵션 메뉴 (...) */}
                      {!isEditing && (
                        <div
                          className="relative ml-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() =>
                              setOpenMenuId(
                                openMenuId === todo.id ? null : todo.id
                              )
                            }
                            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {openMenuId === todo.id && (
                            <div className="absolute right-0 top-7 w-44 bg-white rounded-2xl shadow-lg border border-zinc-200/90 py-1.5 z-20 text-xs">
                              <button
                                onClick={() => startEditingTodo(todo)}
                                className="w-full px-3.5 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700"
                              >
                                <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                                수정하기
                              </button>
                              <button
                                onClick={() =>
                                  handleCopyTodoToDate(todo, tomorrowStr, false)
                                }
                                className="w-full px-3.5 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700"
                              >
                                <Copy className="w-3.5 h-3.5 text-zinc-400" />
                                내일 또 하기
                              </button>
                              <button
                                onClick={() =>
                                  handleCopyTodoToDate(todo, tomorrowStr, true)
                                }
                                className="w-full px-3.5 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700"
                              >
                                <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
                                내일로 미루기
                              </button>
                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setCustomTargetDate(addDays(selectedDate, 1));
                                  setCopyModalTodo(todo);
                                }}
                                className="w-full px-3.5 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700"
                              >
                                <CalendarIcon className="w-3.5 h-3.5 text-zinc-400" />
                                다른 날짜로 복사...
                              </button>

                              <div className="my-1 border-t border-zinc-100" />

                              <button
                                onClick={() => handleTogglePrivacy(todo)}
                                className="w-full px-3.5 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700"
                              >
                                {todo.is_private ? (
                                  <>
                                    <Unlock className="w-3.5 h-3.5 text-zinc-400" />
                                    친구에게 공개하기
                                  </>
                                ) : (
                                  <>
                                    <Lock className="w-3.5 h-3.5 text-zinc-400" />
                                    나만 보기 설정
                                  </>
                                )}
                              </button>

                              <div className="my-1 border-t border-zinc-100" />

                              <button
                                onClick={() => handleDeleteTodo(todo.id)}
                                className="w-full px-3.5 py-2 text-left hover:bg-red-50 flex items-center gap-2 text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                삭제하기
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            /* ================= 함께 보기 뷰 (팔로우한 친구만) ================= */
            <div>
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h1 className="text-lg font-bold tracking-tight">
                    함께하는 하루
                  </h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {formatKoreanDate(selectedDate)} · 팔로우한 친구{' '}
                    {followingUsers.length}명
                  </p>
                </div>
                <button
                  onClick={() => setShowFriendModal(true)}
                  className="text-xs font-medium px-3 py-1.5 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 transition-colors"
                >
                  + 친구 찾기
                </button>
              </div>

              {followingUsers.length === 0 ? (
                <div className="text-center py-12 px-4 rounded-2xl border border-dashed border-zinc-200">
                  <p className="text-sm font-medium text-zinc-700 mb-1">
                    아직 팔로우한 친구가 없어요
                  </p>
                  <p className="text-xs text-zinc-400 mb-4">
                    친구를 검색해 팔로우 신청을 보내고 상대가 수락하면 투두와
                    오늘의 한 곡을 함께 볼 수 있어요.
                  </p>
                  <button
                    onClick={() => setShowFriendModal(true)}
                    className="text-xs font-medium px-4 py-2 rounded-xl bg-zinc-900 text-white"
                  >
                    친구 찾아보기
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {followingUsers.map((friend) => {
                    const publicTodos = sortTodos(
                      todos.filter(
                        (t) =>
                          t.user_id === friend.id &&
                          t.date === selectedDate &&
                          !t.is_private
                      )
                    );
                    const doneCount = publicTodos.filter(
                      (t) => t.is_done
                    ).length;

                    const friendSong = dailySongs.find(
                      (s) =>
                        s.user_id === friend.id && s.date === selectedDate
                    );

                    return (
                      <div
                        key={friend.id}
                        className="p-4 rounded-2xl border border-zinc-200/80 bg-zinc-50/40"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <button
                            type="button"
                            onClick={() => openUserProfileModal(friend)}
                            className="flex items-center gap-2.5 text-left group"
                            title="프로필 보기"
                          >
                            <div className="w-7 h-7 rounded-full bg-zinc-900 text-white text-xs font-semibold flex items-center justify-center group-hover:scale-105 transition-transform">
                              {friend.name?.[0] || '?'}
                            </div>
                            <div>
                              <p className="text-sm font-semibold leading-none group-hover:underline">
                                {friend.name}
                              </p>
                              <p className="text-[11px] text-zinc-400 mt-1">
                                {friend.handle}
                              </p>
                            </div>
                          </button>

                          <span className="text-xs font-medium text-zinc-500">
                            {publicTodos.length === 0
                              ? '일정 없음'
                              : `${doneCount}/${publicTodos.length} 완료`}
                          </span>
                        </div>

                        {/* 친구의 오늘의 한 곡 */}
                        {friendSong && (
                          <div className="mb-3 flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-zinc-200/70">
                            {friendSong.artwork_url ? (
                              <img
                                src={friendSong.artwork_url}
                                alt={friendSong.track_name}
                                className="w-7 h-7 rounded-md object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-md bg-zinc-100 flex items-center justify-center shrink-0">
                                <Music className="w-3.5 h-3.5 text-zinc-500" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-semibold text-zinc-800 truncate">
                                {friendSong.track_name}
                              </p>
                              <p className="text-[10px] text-zinc-400 truncate">
                                {friendSong.artist_name}
                              </p>
                            </div>
                            <Music className="w-3 h-3 text-zinc-400 shrink-0" />
                          </div>
                        )}

                        {publicTodos.length === 0 ? (
                          <p className="text-xs text-zinc-400 py-1">
                            공유된 할 일이 없습니다.
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {publicTodos.map((item) => {
                              const myReaction = sentReactions.find(
                                (r) => r.todo_id === item.id
                              );

                              return (
                                <li
                                  key={item.id}
                                  className="group flex items-center justify-between gap-2 text-xs py-1 px-1.5 -mx-1.5 rounded-lg hover:bg-white/80 transition-colors relative"
                                >
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <span
                                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                        item.is_done
                                          ? 'bg-zinc-900 text-white'
                                          : 'border border-zinc-300 bg-white'
                                      }`}
                                    >
                                      {item.is_done && (
                                        <Check className="w-3 h-3 stroke-[2.5]" />
                                      )}
                                    </span>
                                    <span
                                      className={`truncate ${
                                        item.is_done
                                          ? 'line-through text-zinc-400'
                                          : 'text-zinc-700'
                                      }`}
                                    >
                                      {item.title}
                                    </span>
                                    {myReaction && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleReactToFriendTodo(
                                            item,
                                            friend,
                                            myReaction.emoji
                                          )
                                        }
                                        className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-white border border-zinc-200 text-[11px] leading-none shadow-2xs shrink-0 hover:bg-zinc-100 transition-colors"
                                        title="클릭하여 반응 취소"
                                      >
                                        {myReaction.emoji}
                                      </button>
                                    )}
                                  </div>

                                  {/* 친구 투두 복사 / 이모티콘 반응 (...) 메뉴 */}
                                  <div
                                    className="relative shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenTogetherMenuId(
                                          openTogetherMenuId === item.id
                                            ? null
                                            : item.id
                                        )
                                      }
                                      className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/60 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                                      title="반응 남기기 또는 내 투두로 복사"
                                    >
                                      <MoreHorizontal className="w-3.5 h-3.5" />
                                    </button>

                                    {openTogetherMenuId === item.id && (
                                      <div className="absolute right-0 top-6 w-48 bg-white rounded-2xl shadow-lg border border-zinc-200/90 p-2 z-30 text-xs">
                                        <p className="text-[10px] font-medium text-zinc-400 px-1.5 mb-1.5">
                                          이모티콘으로 반응하기
                                        </p>
                                        <div className="flex items-center justify-between gap-1 px-1 pb-2 mb-1.5 border-b border-zinc-100">
                                          {PRESET_EMOJIS.map((emoji) => {
                                            const isSelected =
                                              myReaction?.emoji === emoji;
                                            return (
                                              <button
                                                key={emoji}
                                                type="button"
                                                onClick={() =>
                                                  handleReactToFriendTodo(
                                                    item,
                                                    friend,
                                                    emoji
                                                  )
                                                }
                                                className={`w-6 h-6 rounded-lg flex items-center justify-center text-sm transition-transform hover:scale-110 ${
                                                  isSelected
                                                    ? 'bg-zinc-900 text-white'
                                                    : 'hover:bg-zinc-100'
                                                }`}
                                              >
                                                {emoji}
                                              </button>
                                            );
                                          })}
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleCopyFriendTodoToMine(
                                              item,
                                              friend
                                            )
                                          }
                                          className="w-full px-2 py-1.5 rounded-lg text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700 font-medium"
                                        >
                                          <Copy className="w-3.5 h-3.5 text-zinc-400" />
                                          내 할 일로 복사하기
                                        </button>
                                      </div>
                                    )}
                                  </div>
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
            </div>
          )}
        </main>

        {/* ================= 스냅샷 미리보기 & 옵션 모달 ================= */}
        {showSnapshotModal && (
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setShowSnapshotModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[380px] p-5 shadow-xl border border-zinc-100 flex flex-col max-h-[90vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-zinc-900" />
                  <h3 className="text-sm font-bold text-zinc-900">
                    오늘의 투두 스냅샷
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSnapshotModal(false)}
                  className="p-1 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 스냅샷 이미지 미리보기 영역 */}
              <div className="flex-1 overflow-y-auto bg-zinc-100/80 rounded-2xl p-3 flex items-center justify-center mb-3.5 border border-zinc-200/60">
                {snapshotPreviewUrl ? (
                  <img
                    src={snapshotPreviewUrl}
                    alt="오늘의 투두 스냅샷 미리보기"
                    className="w-full max-w-[270px] h-auto shadow-sm bg-white"
                  />
                ) : (
                  <div className="py-12">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                  </div>
                )}
              </div>

              {/* 스냅샷 커스텀 옵션 컨트롤 */}
              <div className="space-y-2.5 mb-4 text-xs">
                {/* 1. 상단 표기 방식: 아이디(@handle) vs 닉네임 */}
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200/70">
                  <span className="text-zinc-600 font-medium">상단 이름 표기</span>
                  <div className="bg-zinc-200/70 p-0.5 rounded-lg flex items-center text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setSnapshotIdentityMode('handle')}
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        snapshotIdentityMode === 'handle'
                          ? 'bg-white text-zinc-900 shadow-2xs'
                          : 'text-zinc-500 hover:text-zinc-800'
                      }`}
                    >
                      아이디
                    </button>
                    <button
                      type="button"
                      onClick={() => setSnapshotIdentityMode('name')}
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        snapshotIdentityMode === 'name'
                          ? 'bg-white text-zinc-900 shadow-2xs'
                          : 'text-zinc-500 hover:text-zinc-800'
                      }`}
                    >
                      닉네임
                    </button>
                  </div>
                </div>

                {/* 2. 디데이 포함 여부 (디데이가 등록되어 있을 때만 표시) */}
                {myDDay && (
                  <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200/70 cursor-pointer">
                    <span className="text-zinc-600 font-medium">
                      디데이({myDDay.title}) 표시
                    </span>
                    <input
                      type="checkbox"
                      checked={snapshotIncludeDDay}
                      onChange={(e) => setSnapshotIncludeDDay(e.target.checked)}
                      className="w-4 h-4 accent-zinc-900 rounded cursor-pointer"
                    />
                  </label>
                )}

                {/* 3. 나만 보기(비공개) 투두 포함 여부 */}
                <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200/70 cursor-pointer">
                  <span className="text-zinc-600 font-medium">
                    나만 보기 투두 포함
                  </span>
                  <input
                    type="checkbox"
                    checked={snapshotIncludePrivate}
                    onChange={(e) =>
                      setSnapshotIncludePrivate(e.target.checked)
                    }
                    className="w-4 h-4 accent-zinc-900 rounded cursor-pointer"
                  />
                </label>
              </div>

              {/* 이미지 다운로드 버튼 */}
              <button
                type="button"
                onClick={handleDownloadSnapshot}
                className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                PNG 이미지로 저장하기
              </button>
            </div>
          </div>
        )}

        {/* ================= 디데이 설정/수정 모달 ================= */}
        {showDDayModal && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setShowDDayModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[340px] p-6 shadow-xl border border-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-base font-bold text-zinc-900">
                  디데이 설정
                </h3>
                <button
                  onClick={() => setShowDDayModal(false)}
                  className="p-1 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-zinc-400 mb-4">
                중요한 일정 하나를 고정해 매일 남은 날짜를 확인하세요.
              </p>

              <form onSubmit={handleSaveDDay} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                    디데이 이름
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={ddayTitleInput}
                    onChange={(e) => setDdayTitleInput(e.target.value)}
                    placeholder="예: 정보처리기사 실기, 유럽 여행"
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                    목표 날짜
                  </label>
                  <input
                    type="date"
                    required
                    value={ddayDateInput}
                    onChange={(e) => setDdayDateInput(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                  />
                </div>

                <div className="pt-2 flex items-center gap-2">
                  {myDDay && (
                    <button
                      type="button"
                      onClick={handleDeleteDDay}
                      disabled={savingDDay}
                      className="px-3.5 py-2.5 rounded-xl border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                    >
                      삭제
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingDDay || !ddayTitleInput.trim()}
                    className="flex-1 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition-colors disabled:opacity-40"
                  >
                    {savingDDay ? '저장 중...' : '저장하기'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ================= 오늘의 한 곡 검색 모달 ================= */}
        {showSongModal && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setShowSongModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[380px] p-6 shadow-xl border border-zinc-100 max-h-[82vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Music className="w-4 h-4 text-zinc-900" />
                  <h3 className="text-base font-bold">오늘의 한 곡</h3>
                </div>
                <button
                  onClick={() => setShowSongModal(false)}
                  className="p-1 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-zinc-400 mb-3">
                {formatKoreanDate(selectedDate)}에 기억하고 싶은 노래를
                검색하세요.
              </p>

              <div className="relative mb-3">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={songQuery}
                  onChange={(e) => setSongQuery(e.target.value)}
                  placeholder="곡 제목 또는 아티스트 검색..."
                  className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[180px]">
                {searchingSongs ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-xs">곡을 찾고 있어요...</span>
                  </div>
                ) : !songQuery.trim() ? (
                  <div className="py-12 text-center text-xs text-zinc-400">
                    가수 이름이나 노래 제목을 입력해 보세요.
                  </div>
                ) : songResults.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-400">
                    검색 결과가 없습니다.
                  </div>
                ) : (
                  songResults.map((track) => (
                    <button
                      key={track.trackId}
                      type="button"
                      disabled={savingSong}
                      onClick={() => handleSelectSong(track)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-50 text-left transition-colors disabled:opacity-50"
                    >
                      <img
                        src={track.artworkUrl60}
                        alt={track.trackName}
                        className="w-10 h-10 rounded-lg object-cover border border-zinc-200 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-zinc-900 truncate">
                          {track.trackName}
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {track.artistName}
                        </p>
                      </div>
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-zinc-100 text-zinc-700 shrink-0">
                        선택
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= 상대방 프로필 & 신고 & 차단 모달 ================= */}
        {selectedUserProfile && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setSelectedUserProfile(null)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[360px] p-6 shadow-xl border border-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              {userModalView === 'profile' ? (
                <>
                  {/* 헤더 */}
                  <div className="flex items-center justify-between mb-5">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-zinc-900" />
                      <h3 className="text-sm font-bold text-zinc-900">
                        프로필
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedUserProfile(null)}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* 아바타 + 닉네임 + 아이디 */}
                  <div className="flex flex-col items-center text-center mb-5">
                    <div className="w-14 h-14 rounded-full bg-zinc-900 text-white text-lg font-bold flex items-center justify-center mb-2.5">
                      {selectedUserProfile.name?.[0] || '?'}
                    </div>
                    <p className="text-base font-bold text-zinc-900">
                      {selectedUserProfile.name}
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {selectedUserProfile.handle}
                    </p>
                  </div>

                  {/* 팔로워 / 팔로잉 수 */}
                  <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-zinc-50 border border-zinc-200/70 mb-5 text-center">
                    <div>
                      <p className="text-sm font-bold text-zinc-900">
                        {selectedUserCounts.loading
                          ? '-'
                          : selectedUserCounts.followers}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">팔로워</p>
                    </div>
                    <div className="border-l border-zinc-200/80">
                      <p className="text-sm font-bold text-zinc-900">
                        {selectedUserCounts.loading
                          ? '-'
                          : selectedUserCounts.following}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">팔로잉</p>
                    </div>
                  </div>

                  {/* 팔로우 관계 액션 버튼 */}
                  <div className="space-y-2 mb-4">
                    {selectedUserRelationship.isFollowing ? (
                      <button
                        type="button"
                        disabled={processingUserAction}
                        onClick={handleUnfollowTargetUser}
                        className="w-full py-2.5 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors disabled:opacity-50"
                      >
                        팔로잉 취소 (언팔로우)
                      </button>
                    ) : selectedUserRelationship.isPending ? (
                      <div className="w-full py-2.5 rounded-xl bg-zinc-100 text-zinc-500 text-xs font-medium text-center flex items-center justify-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        팔로우 수락 대기중
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={processingUserAction}
                        onClick={() =>
                          handleSendFollowRequest(selectedUserProfile)
                        }
                        className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        팔로우 신청
                      </button>
                    )}

                    {selectedUserRelationship.isFollower && (
                      <button
                        type="button"
                        disabled={processingUserAction}
                        onClick={handleRemoveFollowerUser}
                        className="w-full py-2 rounded-xl text-xs font-medium text-zinc-500 hover:text-zinc-800 hover:bg-zinc-50 transition-colors disabled:opacity-50"
                      >
                        내 팔로워에서 삭제
                      </button>
                    )}
                  </div>

                  {/* 신고하기 / 차단하기 하단 영역 */}
                  <div className="pt-3 border-t border-zinc-100 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setUserModalView('report')}
                      className="py-2 rounded-xl text-xs font-medium text-zinc-500 hover:text-amber-700 hover:bg-amber-50/70 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      신고하기
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserModalView('blockConfirm')}
                      className="py-2 rounded-xl text-xs font-medium text-zinc-500 hover:text-red-600 hover:bg-red-50/70 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      차단하기
                    </button>
                  </div>
                </>
              ) : userModalView === 'report' ? (
                /* ================= 신고하기 뷰 ================= */
                <>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setUserModalView('profile')}
                        className="p-1 -ml-1 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <h3 className="text-sm font-bold text-zinc-900">
                        사용자 신고하기
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedUserProfile(null)}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-zinc-500 mb-3">
                    <span className="font-semibold text-zinc-800">
                      {selectedUserProfile.name}
                    </span>
                    님의 어떤 점이 불편하셨나요?
                  </p>

                  <form onSubmit={handleSubmitReport} className="space-y-3">
                    <div className="space-y-1.5">
                      {REPORT_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setReportCategory(cat)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs font-medium transition-colors flex items-center justify-between ${
                            reportCategory === cat
                              ? 'border-zinc-900 bg-zinc-900 text-white'
                              : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                          }`}
                        >
                          <span>{cat}</span>
                          {reportCategory === cat && (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ))}
                    </div>

                    <div>
                      <textarea
                        rows={3}
                        maxLength={300}
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        placeholder={
                          reportCategory === '기타 (직접 입력)'
                            ? '신고 사유를 자세히 적어주세요 (필수)'
                            : '추가로 전달할 내용이 있다면 적어주세요 (선택)'
                        }
                        className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900 resize-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingReport}
                      className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors disabled:opacity-50"
                    >
                      {submittingReport ? '접수 중...' : '신고 접수하기'}
                    </button>
                  </form>
                </>
              ) : (
                /* ================= 차단 확인 뷰 ================= */
                <>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setUserModalView('profile')}
                        className="p-1 -ml-1 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <h3 className="text-sm font-bold text-red-600">
                        사용자 차단
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedUserProfile(null)}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-red-50/70 border border-red-100 mb-4">
                    <p className="text-xs font-semibold text-zinc-900 mb-1.5">
                      {selectedUserProfile.name}님을 차단할까요?
                    </p>
                    <ul className="text-[11px] text-zinc-600 space-y-1 list-disc pl-4">
                      <li>서로의 팔로우 및 팔로잉 관계가 즉시 해제됩니다.</li>
                      <li>함께 보기와 친구 검색에서 서로 표시되지 않습니다.</li>
                      <li>
                        설정 &gt; 차단 관리에서 언제든 차단을 해제할 수 있어요.
                      </li>
                    </ul>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setUserModalView('profile')}
                      className="py-2.5 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={processingUserAction}
                      onClick={handleBlockTargetUser}
                      className="py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors disabled:opacity-50"
                    >
                      {processingUserAction ? '차단 중...' : '차단하기'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================= 설정 모달 (메인 / 계정 / 차단 관리 / 회원탈퇴) ================= */}
        {showSettingsModal && myProfile && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setShowSettingsModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[380px] p-6 shadow-xl border border-zinc-100 max-h-[85vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {settingsView === 'main' ? (
                <>
                  {/* 메인 설정 뷰 헤더 */}
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <Settings className="w-4 h-4 text-zinc-900" />
                      <h3 className="text-base font-bold">설정</h3>
                    </div>
                    <button
                      onClick={() => setShowSettingsModal(false)}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-5 pr-0.5">
                    {/* 1. 내 프로필 요약 카드 + 계정 / 차단 관리 진입 */}
                    <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/70">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-zinc-900 text-white text-sm font-bold flex items-center justify-center shrink-0">
                            {myProfile.name?.[0] || '?'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-zinc-900 truncate">
                              {myProfile.name}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {myProfile.handle} · {session.user.email}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSettingsView('account')}
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-100 transition-colors flex items-center gap-1 shrink-0"
                        >
                          계정
                          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                        </button>
                      </div>

                      {/* 차단 관리 바로가기 */}
                      <button
                        type="button"
                        onClick={() => {
                          if (myUserId) refreshBlocks(myUserId);
                          setSettingsView('blocked');
                        }}
                        className="mt-3 pt-2.5 border-t border-zinc-200/70 w-full flex items-center justify-between text-xs text-zinc-600 hover:text-zinc-900 transition-colors"
                      >
                        <span className="flex items-center gap-1.5 font-medium">
                          <Ban className="w-3.5 h-3.5 text-zinc-400" />
                          차단 관리
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-zinc-400">
                          {blockedUsersList.length}명
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    </div>

                    {/* 2. 내 고유 초대 링크 */}
                    <div>
                      <p className="text-xs font-semibold text-zinc-700 mb-2">
                        친구 초대 링크
                      </p>
                      <div className="flex items-center gap-1.5 p-2 rounded-xl bg-zinc-50 border border-zinc-200">
                        <input
                          type="text"
                          readOnly
                          value={myInviteUrl}
                          onFocus={(e) => e.target.select()}
                          className="w-full bg-transparent text-[11px] text-zinc-600 px-1.5 focus:outline-none truncate"
                        />
                        <button
                          type="button"
                          onClick={handleCopyInviteLink}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-[11px] font-medium hover:bg-zinc-800 transition-colors flex items-center gap-1 shrink-0"
                        >
                          {copiedInvite ? (
                            <>
                              <Check className="w-3 h-3" />
                              복사됨
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              복사
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1.5">
                        링크를 공유하면 친구가 접속 후 바로 팔로우 신청을 보낼 수
                        있어요.
                      </p>
                    </div>

                    {/* 3. 팔로워 / 팔로잉 리스트 */}
                    <div>
                      <div className="grid grid-cols-2 bg-zinc-100 p-1 rounded-xl text-xs font-medium mb-2.5">
                        <button
                          type="button"
                          onClick={() => setProfileTab('followers')}
                          className={`py-1.5 rounded-lg transition-all ${
                            profileTab === 'followers'
                              ? 'bg-white text-zinc-900 shadow-xs'
                              : 'text-zinc-500 hover:text-zinc-800'
                          }`}
                        >
                          팔로워 {followerUsers.length}
                        </button>
                        <button
                          type="button"
                          onClick={() => setProfileTab('following')}
                          className={`py-1.5 rounded-lg transition-all ${
                            profileTab === 'following'
                              ? 'bg-white text-zinc-900 shadow-xs'
                              : 'text-zinc-500 hover:text-zinc-800'
                          }`}
                        >
                          팔로잉 {followingUsers.length}
                        </button>
                      </div>

                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {profileTab === 'followers' ? (
                          followerUsers.length === 0 ? (
                            <p className="text-center text-xs text-zinc-400 py-5">
                              아직 나를 팔로우하는 친구가 없어요.
                            </p>
                          ) : (
                            followerUsers.map((user) => (
                              <button
                                key={user.id}
                                type="button"
                                onClick={() => openUserProfileModal(user)}
                                className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-zinc-50 text-left transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-7 h-7 rounded-full bg-zinc-200 text-zinc-700 text-xs font-semibold flex items-center justify-center shrink-0">
                                    {user.name?.[0] || '?'}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-zinc-900 truncate">
                                      {user.name}
                                    </p>
                                    <p className="text-[11px] text-zinc-400 truncate">
                                      {user.handle}
                                    </p>
                                  </div>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                              </button>
                            ))
                          )
                        ) : followingUsers.length === 0 ? (
                          <p className="text-center text-xs text-zinc-400 py-5">
                            아직 팔로우 중인 친구가 없어요.
                          </p>
                        ) : (
                          followingUsers.map((user) => (
                            <button
                              key={user.id}
                              type="button"
                              onClick={() => openUserProfileModal(user)}
                              className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-zinc-50 text-left transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-7 h-7 rounded-full bg-zinc-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                                  {user.name?.[0] || '?'}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-zinc-900 truncate">
                                    {user.name}
                                  </p>
                                  <p className="text-[11px] text-zinc-400 truncate">
                                    {user.handle}
                                  </p>
                                </div>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 하단 로그아웃 버튼 */}
                  <div className="pt-4 mt-4 border-t border-zinc-100">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full py-2.5 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50/50 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      로그아웃
                    </button>
                  </div>
                </>
              ) : settingsView === 'account' ? (
                /* ================= 계정 서브 뷰 (닉네임, 비밀번호, 회원탈퇴) ================= */
                <>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSettingsView('main')}
                        className="p-1 -ml-1 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                        title="뒤로 가기"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <h3 className="text-base font-bold">계정</h3>
                    </div>
                    <button
                      onClick={() => setShowSettingsModal(false)}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-5 pr-0.5">
                    {/* 닉네임 변경 */}
                    <form onSubmit={handleSaveProfile}>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                        닉네임 변경
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={20}
                          value={editNicknameInput}
                          onChange={(e) => setEditNicknameInput(e.target.value)}
                          placeholder="새 닉네임 입력"
                          className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                        />
                        <button
                          type="submit"
                          disabled={
                            savingProfile ||
                            !editNicknameInput.trim() ||
                            editNicknameInput.trim() === myProfile.name
                          }
                          className="px-3.5 py-2 rounded-xl bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition-colors disabled:opacity-40 shrink-0"
                        >
                          {savingProfile ? '저장 중' : '저장'}
                        </button>
                      </div>
                    </form>

                    {/* 비밀번호 변경 */}
                    <form
                      onSubmit={handleChangePassword}
                      className="pt-4 border-t border-zinc-100 space-y-2.5"
                    >
                      <label className="block text-xs font-semibold text-zinc-700">
                        비밀번호 변경
                      </label>
                      <input
                        type="password"
                        minLength={6}
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder="새 비밀번호 (6자 이상)"
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                      />
                      <input
                        type="password"
                        minLength={6}
                        value={confirmPasswordInput}
                        onChange={(e) =>
                          setConfirmPasswordInput(e.target.value)
                        }
                        placeholder="새 비밀번호 확인"
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                      />
                      <button
                        type="submit"
                        disabled={
                          savingPassword ||
                          !newPasswordInput ||
                          !confirmPasswordInput
                        }
                        className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition-colors disabled:opacity-40"
                      >
                        {savingPassword ? '변경 중...' : '비밀번호 변경하기'}
                      </button>
                    </form>

                    {/* 회원탈퇴 */}
                    <div className="pt-4 border-t border-zinc-100">
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteConfirmText('');
                          setSettingsView('deleteConfirm');
                        }}
                        className="w-full py-2.5 rounded-xl border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        회원탈퇴
                      </button>
                    </div>
                  </div>
                </>
              ) : settingsView === 'deleteConfirm' ? (
                /* ================= 회원탈퇴 최종 확인 서브 뷰 ================= */
                <>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSettingsView('account')}
                        className="p-1 -ml-1 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                        title="뒤로 가기"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <h3 className="text-base font-bold text-red-600">
                        회원탈퇴
                      </h3>
                    </div>
                    <button
                      onClick={() => setShowSettingsModal(false)}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-red-50/70 border border-red-100 mb-4">
                    <p className="text-xs font-semibold text-zinc-900 mb-1.5">
                      정말 탈퇴하시겠어요?
                    </p>
                    <ul className="text-[11px] text-zinc-600 space-y-1 list-disc pl-4">
                      <li>
                        모든 할 일, 디데이, 오늘의 한 곡 기록이 즉시 삭제됩니다.
                      </li>
                      <li>팔로워·팔로잉 관계와 프로필 정보가 모두 사라집니다.</li>
                      <li>삭제된 계정과 데이터는 다시 복구할 수 없습니다.</li>
                    </ul>
                  </div>

                  <form onSubmit={handleDeleteAccount} className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-500 mb-1.5">
                        계속하려면 아래에{' '}
                        <span className="font-bold text-red-600">탈퇴하기</span>
                        를 입력해 주세요.
                      </label>
                      <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder="탈퇴하기"
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-red-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSettingsView('account')}
                        className="py-2.5 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={
                          deleteConfirmText.trim() !== '탈퇴하기' ||
                          deletingAccount
                        }
                        className="py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors disabled:opacity-40"
                      >
                        {deletingAccount ? '탈퇴 처리 중...' : '영구 탈퇴'}
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                /* ================= 차단 관리 서브 뷰 ================= */
                <>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSettingsView('main')}
                        className="p-1 -ml-1 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                        title="뒤로 가기"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <h3 className="text-base font-bold">차단 관리</h3>
                    </div>
                    <button
                      onClick={() => setShowSettingsModal(false)}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-zinc-400 mb-3">
                    차단을 해제하면 친구 검색에서 다시 찾고 팔로우할 수 있어요.
                  </p>

                  <div className="flex-1 overflow-y-auto space-y-2 max-h-72 pr-0.5">
                    {blockedUsersList.length === 0 ? (
                      <div className="py-12 text-center text-xs text-zinc-400">
                        차단한 사용자가 없습니다.
                      </div>
                    ) : (
                      blockedUsersList.map((user) => (
                        <div
                          key={user.id}
                          className="flex items-center justify-between p-2.5 rounded-xl border border-zinc-100 bg-zinc-50/60"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-zinc-200 text-zinc-700 text-xs font-semibold flex items-center justify-center shrink-0">
                              {user.name?.[0] || '?'}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-zinc-900 truncate">
                                {user.name}
                              </p>
                              {user.handle && (
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {user.handle}
                                </p>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={unblockingUserId === user.id}
                            onClick={() => handleUnblockUser(user)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-100 transition-colors disabled:opacity-50 shrink-0"
                          >
                            {unblockingUserId === user.id
                              ? '해제 중...'
                              : '차단 해제'}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================= 날짜 선택 복사 모달 ================= */}
        {copyModalTodo && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setCopyModalTodo(null)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[340px] p-6 shadow-xl border border-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-bold mb-1">다른 날짜로 복사</h3>
              <p className="text-xs text-zinc-500 mb-4 truncate">
                "{copyModalTodo.title}"
              </p>

              <label className="block text-xs font-medium text-zinc-600 mb-1.5">
                목표 날짜 선택
              </label>
              <input
                type="date"
                value={customTargetDate}
                onChange={(e) => setCustomTargetDate(e.target.value)}
                className="w-full border border-zinc-200 rounded-xl px-3 py-2 text-sm mb-5 focus:outline-none focus:border-zinc-900"
              />

              <div className="flex gap-2">
                <button
                  onClick={() => setCopyModalTodo(null)}
                  className="flex-1 py-2.5 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                >
                  취소
                </button>
                <button
                  onClick={() =>
                    handleCopyTodoToDate(copyModalTodo, customTargetDate, false)
                  }
                  className="flex-1 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800"
                >
                  복사하기
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= 친구 찾기 및 팔로우 신청 모달 ================= */}
        {showFriendModal && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setShowFriendModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[360px] p-6 shadow-xl border border-zinc-100 max-h-[80vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold">친구 찾기</h3>
                <button
                  onClick={() => setShowFriendModal(false)}
                  className="p-1 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 검색창 */}
              <div className="relative mb-4">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={friendSearchQuery}
                  onChange={(e) => setFriendSearchQuery(e.target.value)}
                  placeholder="닉네임 또는 @아이디 검색"
                  className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-zinc-900"
                />
              </div>

              <div className="space-y-2.5 overflow-y-auto flex-1 pr-1">
                {discoverableUsers.length === 0 ? (
                  <p className="text-center text-xs text-zinc-400 py-8">
                    검색된 사용자가 없습니다.
                  </p>
                ) : (
                  discoverableUsers.map((user) => {
                    const relation = outgoingFollows.find(
                      (f) => f.following_id === user.id
                    );
                    const status = relation?.status;

                    return (
                      <div
                        key={user.id}
                        className="flex items-center justify-between p-2.5 rounded-2xl border border-zinc-100 hover:bg-zinc-50/70"
                      >
                        <button
                          type="button"
                          onClick={() => openUserProfileModal(user)}
                          className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                        >
                          <div className="w-8 h-8 rounded-full bg-zinc-100 text-zinc-800 text-xs font-bold flex items-center justify-center shrink-0">
                            {user.name?.[0] || '?'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate hover:underline">
                              {user.name}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {user.handle}
                            </p>
                          </div>
                        </button>

                        {status === 'accepted' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 bg-zinc-100 px-2.5 py-1.5 rounded-xl shrink-0">
                            <UserCheck className="w-3 h-3" />
                            팔로잉
                          </span>
                        ) : status === 'pending' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-xl shrink-0">
                            <Clock className="w-3 h-3" />
                            수락 대기중
                          </span>
                        ) : (
                          <button
                            onClick={() => handleSendFollowRequest(user)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium bg-zinc-900 text-white px-3 py-1.5 rounded-xl hover:bg-zinc-800 transition-colors shrink-0"
                          >
                            <UserPlus className="w-3 h-3" />
                            팔로우 신청
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= 알림함 모달 (팔로우 요청 + 친구 투두 반응/복사) ================= */}
        {showNotificationModal && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4 z-50"
            onClick={() => setShowNotificationModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-[360px] p-6 shadow-xl border border-zinc-100 max-h-[80vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold">알림</h3>
                <button
                  onClick={() => setShowNotificationModal(false)}
                  className="p-1 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {totalNotificationCount === 0 ? (
                <div className="text-center py-10">
                  <p className="text-xs text-zinc-400">
                    새로운 알림이 없습니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 overflow-y-auto flex-1 pr-1">
                  {/* 친구 할 일 반응 / 복사 알림 */}
                  {unreadTodoInteractionAlerts.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-zinc-400 mb-2">
                        할 일 소식
                      </p>
                      <div className="space-y-2">
                        {unreadTodoInteractionAlerts.map((alert) => (
                          <div
                            key={alert.id}
                            className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/70 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-7 h-7 rounded-full bg-white border border-zinc-200 flex items-center justify-center text-sm shrink-0">
                                {alert.type === 'reaction' ? (
                                  alert.emoji
                                ) : (
                                  <Copy className="w-3.5 h-3.5 text-zinc-700" />
                                )}
                              </span>
                              <p className="text-xs text-zinc-700 leading-snug">
                                <span className="font-semibold">
                                  {alert.sender.name}
                                </span>
                                님이{' '}
                                <span className="font-medium text-zinc-900">
                                  '{alert.todo_title_snapshot}'
                                </span>
                                {alert.type === 'reaction'
                                  ? ` 할 일에 ${alert.emoji} 반응을 남겼어요.`
                                  : ' 할 일을 내 투두로 복사했어요.'}
                              </p>
                            </div>
                            <button
                              onClick={() =>
                                handleDismissInteractionAlert(alert.id)
                              }
                              className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 shrink-0 px-2 py-1"
                            >
                              확인
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 받은 팔로우 신청 */}
                  {pendingRequests.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-zinc-400 mb-2">
                        받은 팔로우 신청
                      </p>
                      <div className="space-y-2">
                        {pendingRequests.map((req) => (
                          <div
                            key={req.follower_id}
                            className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/70 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">
                                {req.user.name}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate">
                                팔로우를 신청했습니다
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() =>
                                  handleRejectFollow(req.follower_id)
                                }
                                className="px-2.5 py-1.5 rounded-xl border border-zinc-200 bg-white text-[11px] font-medium text-zinc-600 hover:bg-zinc-100"
                              >
                                거절
                              </button>
                              <button
                                onClick={() =>
                                  handleAcceptFollow(req.follower_id)
                                }
                                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 text-white text-[11px] font-medium hover:bg-zinc-800"
                              >
                                수락
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 수락된 팔로우 알림 */}
                  {unreadAcceptedAlerts.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-zinc-400 mb-2">
                        소식
                      </p>
                      <div className="space-y-2">
                        {unreadAcceptedAlerts.map((alert) => (
                          <div
                            key={alert.following_id}
                            className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/70 flex items-center justify-between gap-2"
                          >
                            <p className="text-xs text-zinc-700">
                              <span className="font-semibold">
                                {alert.user.name}
                              </span>
                              님이 팔로우 신청을 수락했어요.
                            </p>
                            <button
                              onClick={() =>
                                handleDismissAcceptedAlert(alert.following_id)
                              }
                              className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 shrink-0 px-2 py-1"
                            >
                              확인
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 하단 토스트 메시지 */}
        {toastMessage && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-zinc-900 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg z-50">
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}