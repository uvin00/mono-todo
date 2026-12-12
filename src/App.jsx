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
  const scale = 3; // 고해상도 레티나 출력
  const width = 360;
  const padX = 28;
  const topPad = 26;
  const bottomPad = 28;

  // 유동 높이 계산 (할 일 개수 & 오늘의 곡 유무에 따라 자연스럽게 확장)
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

  // 배터리 & 달성률 퍼센트 (우측 정렬)
  const batW = 34;
  const batH = 16;
  const batCapW = 2.5;
  const batCapH = 7;
  const batX = width - padX - batW - batCapW;
  const batY = y + 3.5;

  // 배터리 외곽
  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = 1.5;
  drawRoundRectPath(ctx, batX, batY, batW, batH, 4);
  ctx.stroke();

  // 배터리 우측 돌출 단자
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

  // 배터리 내부 게이지 (달성률 비율에 맞춰 채움)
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

  // 달성률 텍스트 (예: 75%)
  const rateStr = `${completionRate}%`;
  ctx.font = `700 13.5px ${fontStack}`;
  ctx.fillStyle = '#27272A';
  const rateWidth = ctx.measureText(rateStr).width;
  const rateX = batX - 7 - rateWidth;
  ctx.fillText(rateStr, rateX, y + 11.5);

  // 사용자 아이디 또는 닉네임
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

    // 곡 제목 & 가수명
    ctx.font = `700 13.5px ${fontStack}`;
    ctx.fillStyle = '#09090B';
    ctx.textBaseline = 'alphabetic';
    const safeTrack = truncateCanvasText(ctx, song.track_name, innerW);
    ctx.fillText(safeTrack, innerLeft, y + 29);

    ctx.font = `400 11px ${fontStack}`;
    ctx.fillStyle = '#27272A';
    const safeArtist = truncateCanvasText(ctx, song.artist_name, innerW);
    ctx.fillText(safeArtist, innerLeft, y + 44);

    // 타임스탬프 & 진행 바 (1:40 —●— 3:15)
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

    // 전체 연한 회색 바
    ctx.strokeStyle = '#A1A1AA';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(trackStartX, barY);
    ctx.lineTo(trackEndX, barY);
    ctx.stroke();

    // 진행된 검은 바
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(trackStartX, barY);
    ctx.lineTo(knobX, barY);
    ctx.stroke();

    // 재생 위치 원형 노브
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.arc(knobX, barY, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // 하단 재생 컨트롤 아이콘 5개 (셔플 / 이전 / 재생원형 / 다음 / 반복)
    const ctrlY = y + 90;
    const centerX = cardX + cardW / 2;

    // 1) 가운데 검은 원 + 흰색 재생 삼각형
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

    // 2) 이전 곡 (◀◀)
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

    // 3) 다음 곡 (▶▶)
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

    // 4) 좌측 셔플 아이콘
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

    // 화살표 끝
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

    // 5) 우측 반복(새로고침 원형 화살표) 아이콘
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

  // 설정 모달 상태 ('main' | 'account' | 'blocked')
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
  const [snapshotIdentityMode, setSnapshotIdentityMode] = useState('handle'); // 'handle' | 'name'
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
      let me = profilesData.find((p) => p.id === userId);
      if (!me && userId) { const { data: ad } = await supabase.auth.getUser(); const u = ad?.user; if (u) { const m = u.user_metadata || {}; const rawName = m.full_name || m.name || m.nickname || (u.email ? u.email.split("@")[0] : "사용자"); const base = (u.email ? u.email.split("@")[0] : "user").replace(/[^a-zA-Z0-9_]/g, "").toLowerCase() || "user"; const { data: cr } = await supabase.from("profiles").upsert({ id: userId, nickname: rawName, username: base + "_" + String(userId).slice(0, 4) }, { onConflict: "id" }).select().single(); if (cr) { me = cr; setAllProfiles([...profilesData, cr]); } } } setMyProfile(me || null);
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

  supabase.auth.getUser().then(({ data, error }) => {
    if (error || !data?.user) {
      supabase.auth.signOut({ scope: "local" });
    }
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

  const handleSocialLogin = async (provider) => { setAuthSubmitting(true); try { const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin, ...(provider === "kakao" ? { scopes: "profile_nickname", queryParams: { scope: "profile_nickname" } } : {}) } }); if (error) throw error; } catch (err) { alert(err.message || "소셜 로그인 오류"); setAuthSubmitting(false); } };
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
      // 1. 카카오 연결 끊기(unlink) Edge Function 먼저 호출
      await supabase.functions.invoke('delete-account');

      // 2. 기존 DB 및 계정 삭제 RPC 호출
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

  // 승인 완료('accepted')된 팔로잉 ID 목록 (차단 유저 제외)
  const acceptedFollowingIds = useMemo(
    () =>
      outgoingFollows
        .filter(
          (f) =>
            f.status === 'accepted' && !blockedUserIds.includes(f.following_id)
        )
        .map((f) => f.following_id),
    [outgoingFollows, blockedUserIds]
  );

  // 승인 완료('accepted')된 팔로워 ID 목록 (차단 유저 제외)
  const acceptedFollowerIds = useMemo(
    () =>
      incomingFollows
        .filter(
          (f) =>
            f.status === 'accepted' && !blockedUserIds.includes(f.follower_id)
        )
        .map((f) => f.follower_id),
    [incomingFollows, blockedUserIds]
  );

  // 나에게 들어온 대기 중('pending') 팔로우 신청 목록 (차단 유저 제외)
  const pendingIncomingRequests = useMemo(
    () =>
      incomingFollows.filter(
        (f) =>
          f.status === 'pending' && !blockedUserIds.includes(f.follower_id)
      ),
    [incomingFollows, blockedUserIds]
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
        (f) =>
          f.status === 'accepted' &&
          f.is_read === false &&
          !blockedUserIds.includes(f.following_id)
      ),
    [outgoingFollows, blockedUserIds]
  );

  // 전체 읽지 않은 알림 총 개수
  const totalUnreadNotifications =
    pendingIncomingRequests.length +
    unreadAcceptedFollows.length +
    receivedInteractions.filter((i) => !blockedUserIds.includes(i.sender_id))
      .length;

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
    if (blockedUserIds.includes(targetUserId)) {
      showToast('차단된 사용자에게는 요청할 수 없어요.');
      return;
    }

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
        showToast('요청을 보낼 수 없는 사용자예요.');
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

  // 함께 보기 피드 데이터 (차단 사용자 제외)
  const togetherFeed = useMemo(() => {
    if (!myProfile) return [];
    const followedFriends = allProfiles.filter(
      (p) =>
        acceptedFollowingIds.includes(p.id) && !blockedUserIds.includes(p.id)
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
    blockedUserIds,
    dailySongs,
    todos,
    selectedDate,
  ]);

  // '@'만 입력했는지 여부 체크용 정제 키워드
  const cleanedSearchKeyword = useMemo(
    () => friendSearchQuery.trim().replace(/^@+/, '').toLowerCase(),
    [friendSearchQuery]
  );

  // 친구 검색 필터링 (차단된 사용자 제외)
  const searchableUsers = useMemo(() => {
    if (!cleanedSearchKeyword) return [];
    const isHandleOnlySearch = friendSearchQuery.trim().startsWith('@');

    return allProfiles
      .filter((p) => p.id !== myUserId && !blockedUserIds.includes(p.id))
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
  }, [
    allProfiles,
    myUserId,
    blockedUserIds,
    friendSearchQuery,
    cleanedSearchKeyword,
  ]);

  // 나에게 요청 보낸 사람들의 프로필 매칭
  const incomingRequestProfiles = useMemo(() => {
    return pendingIncomingRequests
      .map((req) => {
        const profile = allProfiles.find((p) => p.id === req.follower_id);
        if (!profile) return null;
        return {
          ...req,
          profile,
        };
      })
      .filter(Boolean);
  }, [pendingIncomingRequests, allProfiles]);

  // 내 요청을 수락한 사람들의 프로필 매칭
  const acceptedNotificationProfiles = useMemo(() => {
    return unreadAcceptedFollows
      .map((item) => {
        const profile = allProfiles.find((p) => p.id === item.following_id);
        if (!profile) return null;
        return {
          ...item,
          profile,
        };
      })
      .filter(Boolean);
  }, [unreadAcceptedFollows, allProfiles]);

  // 나에게 온 할 일 알림/반응의 보낸 사람 프로필 매칭
  const receivedInteractionProfiles = useMemo(() => {
    return receivedInteractions
      .filter((item) => !blockedUserIds.includes(item.sender_id))
      .map((item) => {
        const profile = allProfiles.find((p) => p.id === item.sender_id);
        if (!profile) return null;
        return {
          ...item,
          senderProfile: profile,
        };
      })
      .filter(Boolean);
  }, [receivedInteractions, blockedUserIds, allProfiles]);

  // 선택된 상대방과 나의 현재 팔로우 상태 계산
  const isFollowingSelectedUser = useMemo(() => {
    if (!selectedUserProfile) return false;
    return outgoingFollows.some(
      (f) => f.following_id === selectedUserProfile.id && f.status === 'accepted'
    );
  }, [selectedUserProfile, outgoingFollows]);

  const isSelectedUserFollowingMe = useMemo(() => {
    if (!selectedUserProfile) return false;
    return incomingFollows.some(
      (f) => f.follower_id === selectedUserProfile.id && f.status === 'accepted'
    );
  }, [selectedUserProfile, incomingFollows]);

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
          <div className="relative my-3"><div className="absolute inset-0 flex items-center"><div className="w-full border-t border-zinc-200" /></div><div className="relative flex justify-center text-xs"><span className="bg-white px-2.5 text-zinc-400">또는 간편 로그인</span></div></div>
          <div className="space-y-2">
            <button type="button" disabled={authSubmitting} onClick={() => handleSocialLogin("kakao")} className="w-full py-2.5 rounded-xl bg-[#FEE500] text-[#191919] text-sm font-semibold hover:brightness-95 transition flex items-center justify-center gap-2 disabled:opacity-50"><svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3C6.48 3 2 6.58 2 11c0 2.83 1.89 5.31 4.71 6.72-.16.59-.61 2.24-.7 2.59-.11.42.15.41.32.3.13-.09 2.09-1.42 2.94-2 .89.13 1.8.2 2.73.2 5.52 0 10-3.58 10-8s-4.48-8-10-8z" /></svg>카카오로 계속하기</button>
            <button type="button" disabled={authSubmitting} onClick={() => handleSocialLogin("google")} className="w-full py-2.5 rounded-xl bg-white border border-zinc-200 text-zinc-800 text-sm font-semibold hover:bg-stone-50 transition flex items-center justify-center gap-2 disabled:opacity-50"><svg className="w-4 h-4" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" /><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" /><path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" /><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" /></svg>Google로 계속하기</button>
          </div>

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
                초대 링크가 만료되었거나 접근할 수 없는 사용자입니다.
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
      className="h-full overflow-hidden bg-stone-100 text-zinc-900 flex justify-center py-0 sm:py-4 px-0 sm:px-4 font-sans"
      onClick={() => {
        setOpenMenuId(null);
        setOpenTogetherMenuId(null);
      }}
    >
      <div className="w-full max-w-md bg-white sm:rounded-3xl sm:shadow-xl sm:border sm:border-stone-200/80 flex flex-col h-full sm:h-full sm:max-h-[820px] relative overflow-hidden">

        {/* 상단 헤더 & 뷰 모드 스위처 */}
        <header className="px-5 pt-3.5 pb-2.5 bg-white sticky top-0 z-20 border-b border-stone-100">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-2.5 h-2.5 rounded-full bg-zinc-900 shrink-0" />
              <h1 className="text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap">
                mntd
              </h1>
              {myProfile && (
                <span className="inline-flex items-center text-[11px] text-zinc-600 bg-stone-100/80 px-2.5 py-0.5 rounded-full font-semibold truncate ml-1 select-none">
                  <span className="truncate">{myProfile.name}</span>
                </span>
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
                    refreshProfiles(myUserId);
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

              {/* 설정 버튼 */}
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
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${viewMode === 'mine'
                ? 'bg-white text-zinc-900 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-800'
                }`}
            >
              <Lock className="w-3.5 h-3.5" />
              내 일정
            </button>
            <button
              onClick={() => setViewMode('together')}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${viewMode === 'together'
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
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${monthlyCompletion.rate === 0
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
                className={`text-[11px] font-medium ${idx === 0 ? 'text-rose-400' : idx === 6 ? 'text-blue-400' : 'text-zinc-400'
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
                    className={`w-7 h-7 flex items-center justify-center rounded-full text-xs font-medium transition-all ${isSelected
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
                        className={`w-1.5 h-1.5 rounded-full ${allDone ? 'bg-emerald-500' : 'bg-zinc-400'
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
        <main className="flex-1 min-h-0 px-5 py-5 overflow-y-auto overscroll-contain space-y-5 pb-32">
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
                        className={`flex items-center justify-between p-3 rounded-xl bg-stone-50/80 hover:bg-stone-100/80 border transition relative ${isDragging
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
                            <div onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === todo.id ? null : todo.id); }} className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer"><span onClick={(e) => e.stopPropagation()} title="드래그해서 순서 변경"
                                className="cursor-grab active:cursor-grabbing text-zinc-300 hover:text-zinc-500 shrink-0"
                              >
                                <GripVertical className="w-4 h-4" />
                              </span>
                              <button onClick={(e) => { e.stopPropagation(); toggleTodo(todo); }}
                                className={`w-5 h-5 rounded-md flex items-center justify-center border transition shrink-0 ${todo.is_done
                                  ? 'bg-zinc-900 border-zinc-900 text-white'
                                  : 'border-zinc-300 bg-white'
                                  }`}
                              >
                                {todo.is_done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              </button>
                              <span
                                className={`text-sm transition cursor-pointer truncate flex-1 ml-1 ${todo.is_done ? 'line-through text-zinc-400' : 'text-zinc-800 font-medium'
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
                                <div onClick={() => setOpenMenuId(null)} className="fixed inset-0 bg-black/30 z-50 flex items-end justify-center animate-[fadeIn_0.2s_ease-out]">
                                  <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-white rounded-t-2xl shadow-2xl border-t border-stone-200 px-3 pt-3 pb-8 text-sm space-y-0.5 animate-[slideUp_0.25s_cubic-bezier(0.16,1,0.3,1)]">
                                  <div className="px-3 py-2.5 mb-1 border-b border-stone-100">
                                    <p className="text-sm font-semibold text-zinc-800 truncate">{todo.title || todo.text || todo.content}</p>
                                  </div>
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

              {/* 1번 시안 위치: 할 일 목록 맨 아래 중앙 '스냅샷 저장' 버튼 */}
              <div className="pt-4 pb-2 flex justify-center">
                <button
                  type="button"
                  onClick={handleOpenSnapshotModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200/80 text-zinc-700 text-xs font-semibold transition"
                >
                  <Camera className="w-3.5 h-3.5 text-zinc-600" />
                  <span>스냅샷 저장</span>
                </button>
              </div>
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
                    className="p-4 rounded-2xl border border-stone-200/80 bg-stone-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {isMe ? (
                          <>
                            <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold bg-zinc-900 text-white shrink-0">
                              {user.name?.[0] || 'U'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-bold text-zinc-900 truncate">
                                  {user.name}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-700 font-semibold shrink-0">
                                  나
                                </span>
                              </div>
                            </div>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openUserProfileModal(user)}
                            className="flex items-center gap-2 min-w-0 text-left group"
                          >
                            <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold bg-stone-200 text-zinc-700 group-hover:bg-zinc-900 group-hover:text-white transition shrink-0">
                              {user.name?.[0] || 'U'}
                            </div>
                            <span className="text-sm font-bold text-zinc-900 group-hover:underline truncate">
                              {user.name}
                            </span>
                          </button>
                        )}

                        {song && (
                          <span
                            title={`${song.track_name} - ${song.artist_name}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-stone-200/80 text-zinc-600 text-[11px] font-medium min-w-0 max-w-[175px]"
                          >
                            <Music className="w-2.5 h-2.5 text-zinc-400 shrink-0" />
                            <span className="truncate whitespace-nowrap">
                              {song.track_name}
                              <span className="text-zinc-400">
                                {' '}
                                · {song.artist_name}
                              </span>
                            </span>
                          </span>
                        )}
                      </div>

                      <span className="text-xs font-semibold text-zinc-500 shrink-0 whitespace-nowrap">
                        {items.length > 0
                          ? `${Math.round((doneCount / items.length) * 100)}%`
                          : '0%'}
                      </span>
                    </div>

                    {items.length === 0 ? (
                      <p className="text-xs text-zinc-400 pl-1">
                        {isMe
                          ? '이 날 공개된 할 일이 없습니다.'
                          : '공개된 할 일 없이 오늘의 곡만 등록했어요.'}
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {items.map((item) => {
                          const myReaction = !isMe
                            ? sentReactions.find((r) => r.todo_id === item.id)
                            : null;

                          return (
                            <li
                              key={item.id} onClick={(e) => { if (!isMe) { e.stopPropagation(); setOpenTogetherMenuId(openTogetherMenuId === item.id ? null : item.id); } }} className={`flex items-center justify-between gap-2 text-sm py-1.5 px-1.5 rounded-lg hover:bg-stone-100/70 transition relative ${!isMe ? "cursor-pointer" : ""}`}><div className="flex items-center gap-2.5 flex-1 min-w-0">{isMe ? (<button onClick={(e) => { e.stopPropagation(); toggleTodo(item); }}
                                    className={`w-[18px] h-[18px] rounded flex items-center justify-center border transition shrink-0 ${item.is_done
                                      ? 'bg-zinc-900 border-zinc-900 text-white'
                                      : 'border-zinc-300 bg-white'
                                      }`}
                                  >
                                    {item.is_done && <Check className="w-3 h-3 stroke-[2.5]" />}
                                  </button>
                                ) : (
                                  <span
                                    className={`w-[18px] h-[18px] rounded flex items-center justify-center border shrink-0 ${item.is_done
                                      ? 'bg-zinc-800 border-zinc-800 text-white'
                                      : 'border-zinc-300 bg-white'
                                      }`}
                                  >
                                    {item.is_done && <Check className="w-3 h-3 stroke-[2.5]" />}
                                  </span>
                                )}
                                <span
                                  className={`truncate ${item.is_done ? 'line-through text-zinc-400' : 'text-zinc-700'
                                    }`}
                                >
                                  {item.title}
                                </span>
                              </div>

                              {!isMe && (
                                <div
                                  className="flex items-center gap-1 shrink-0 relative"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {item.is_done && myReaction && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenTogetherMenuId(
                                          openTogetherMenuId === item.id ? null : item.id
                                        )
                                      }
                                      title="반응 수정/삭제"
                                      className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-full bg-white border border-stone-200 text-xs shadow-2xs hover:bg-stone-50 transition"
                                    >
                                      {myReaction.emoji}
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => setOpenTogetherMenuId(openTogetherMenuId === item.id ? null : item.id)}
                                      aria-label="친구 할 일 메뉴"
                                    className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-stone-200/70 transition"
                                  >
                                    <MoreHorizontal className="w-3.5 h-3.5" />
                                  </button>

                                  {openTogetherMenuId === item.id && (
                                    <div onClick={() => setOpenTogetherMenuId(null)} className="fixed inset-0 bg-black/30 z-50 flex items-end justify-center animate-[fadeIn_0.2s_ease-out]">
                                    <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-white rounded-t-2xl shadow-2xl border-t border-stone-200 px-3 pt-3 pb-8 text-sm space-y-1 animate-[slideUp_0.25s_cubic-bezier(0.16,1,0.3,1)]">
                                      <div className="px-3 py-2.5 mb-1 border-b border-stone-100">
                                        <p className="text-sm font-semibold text-zinc-800 truncate">{item.title || item.text || item.content}</p>
                                      </div>
                                      {!item.is_done ? (
                                        <button
                                          type="button"
                                          onClick={() => handleSendRemind(item, user)}
                                          className="w-full px-3.5 py-2 text-left hover:bg-stone-50 flex items-center gap-2 text-zinc-700 font-medium"
                                        >
                                          <Bell className="w-3.5 h-3.5 text-zinc-500" />
                                          알림 보내기
                                        </button>
                                      ) : (
                                        <div className="px-3 py-1.5 space-y-2">
                                          <p className="text-[11px] font-semibold text-zinc-500">
                                            {myReaction ? '반응 수정하기' : '반응 보내기'}
                                          </p>
                                          <div className="grid grid-cols-6 gap-1">
                                            {PRESET_EMOJIS.map((emoji) => (
                                              <button
                                                key={emoji}
                                                type="button"
                                                onClick={() =>
                                                  handleSendOrUpdateReaction(item, user, emoji)
                                                }
                                                className={`h-7 rounded-lg flex items-center justify-center text-sm hover:bg-stone-100 transition ${myReaction?.emoji === emoji
                                                  ? 'bg-stone-200/80 ring-1 ring-zinc-400'
                                                  : ''
                                                  }`}
                                              >
                                                {emoji}
                                              </button>
                                            ))}
                                          </div>

                                          {myReaction && (
                                            <>
                                              <div className="border-t border-stone-100 pt-1" />
                                              <button
                                                type="button"
                                                onClick={() => handleDeleteReaction(myReaction)}
                                                className="w-full py-1.5 text-left hover:bg-rose-50 rounded-md px-1.5 flex items-center gap-1.5 text-rose-500 font-medium"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                                반응 삭제하기
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      )}
                                    </div>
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

              {acceptedFollowingIds.length === 0 && (
                <div className="p-4 rounded-2xl border border-dashed border-stone-200 text-center space-y-2">
                  <p className="text-xs text-zinc-400">
                    아직 팔로우한 친구가 없습니다.
                  </p>
                  <button
                    onClick={() => {
                      setFriendSearchQuery('');
                      setShowFriendModal(true);
                    }}
                    className="text-xs font-semibold text-zinc-800 underline"
                  >
                    + 친구 검색해서 팔로우 요청 보내기
                  </button>
                </div>
              )}
            </div>
          )}
        </main>

        {/* 모달 1: 다른 날 또 하기 */}
        {copyModalTodo && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-xs p-5 shadow-xl space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-zinc-900">다른 날 또 하기</h3>
                <p className="text-xs text-zinc-500 truncate">"{copyModalTodo.title}"</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-600">복제할 날짜 선택</label>
                <input
                  type="date"
                  value={customTargetDate}
                  onChange={(e) => setCustomTargetDate(e.target.value)}
                  className="w-full text-sm border border-stone-200 rounded-xl px-3 py-2 outline-none focus:border-zinc-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  onClick={() => setCopyModalTodo(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-500 hover:bg-stone-100"
                >
                  취소
                </button>
                <button
                  onClick={confirmCopyToOtherDay}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800"
                >
                  복제하기
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 모달 2: 친구 찾기 */}
        {showFriendModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-zinc-900">친구 찾기</h3>
                  <p className="text-[11px] text-zinc-400">
                    닉네임 또는 @아이디로 검색해 팔로우 신청을 보내세요.
                  </p>
                </div>
                <button
                  onClick={() => setShowFriendModal(false)}
                  className="text-xs text-zinc-400 hover:text-zinc-700"
                >
                  닫기
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={friendSearchQuery}
                  onChange={(e) => setFriendSearchQuery(e.target.value)}
                  placeholder="닉네임 또는 @아이디 입력..."
                  autoFocus
                  className="w-full text-xs bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl pl-8 pr-8 py-2.5 outline-none transition"
                />
                {friendSearchQuery && (
                  <button
                    onClick={() => setFriendSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {!cleanedSearchKeyword ? (
                  <div className="py-10 text-center space-y-1">
                    <p className="text-xs text-zinc-400">
                      친구의 닉네임이나 @아이디를 입력해 주세요.
                    </p>
                    <p className="text-[11px] text-zinc-300">
                      입력한 글자로 시작하는 사용자만 표시됩니다.
                    </p>
                  </div>
                ) : searchableUsers.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-8">
                    '{friendSearchQuery}'로 시작하는 사용자가 없습니다.
                  </p>
                ) : (
                  searchableUsers.map((user) => {
                    const followRel = outgoingFollows.find(
                      (f) => f.following_id === user.id
                    );
                    const status = followRel?.status;

                    return (
                      <div
                        key={user.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50"
                      >
                        <button
                          type="button"
                          onClick={() => openUserProfileModal(user)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                        >
                          <div className="w-8 h-8 rounded-full bg-stone-200 group-hover:bg-zinc-900 group-hover:text-white transition flex items-center justify-center text-xs font-bold text-zinc-700 shrink-0">
                            {user.name?.[0] || 'U'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-zinc-800 group-hover:underline truncate">
                              {user.name}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {user.handle}
                            </p>
                          </div>
                        </button>

                        <button
                          onClick={() => handleFollowAction(user.id)}
                          className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 ${status === 'accepted'
                            ? 'bg-zinc-900 text-white'
                            : status === 'pending'
                              ? 'bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100'
                              : 'bg-white border border-stone-200 text-zinc-700 hover:bg-stone-100'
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
                              팔로우 신청
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* 모달 3: 알림함 */}
        {showNotificationModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-zinc-900">알림</h3>
                  <p className="text-[11px] text-zinc-400">
                    팔로우 요청 및 친구들의 할 일 반응을 확인하세요.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(acceptedNotificationProfiles.length > 0 ||
                    receivedInteractionProfiles.length > 0) && (
                      <button
                        onClick={handleDismissAllNotifications}
                        className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900"
                      >
                        모두 읽음
                      </button>
                    )}
                  <button
                    onClick={() => setShowNotificationModal(false)}
                    className="text-xs text-zinc-400 hover:text-zinc-700"
                  >
                    닫기
                  </button>
                </div>
              </div>

              <div className="space-y-4 max-h-80 overflow-y-auto pr-0.5">
                {receivedInteractionProfiles.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-zinc-500">
                      할 일 응원 · 알림 ({receivedInteractionProfiles.length})
                    </p>
                    {receivedInteractionProfiles.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50 border border-stone-200/70 gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="w-8 h-8 rounded-full bg-zinc-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                            {item.type === 'reaction' && item.emoji
                              ? item.emoji
                              : item.senderProfile.name?.[0] || 'U'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs text-zinc-700 leading-snug">
                              <span className="font-bold text-zinc-900">
                                {item.senderProfile.name}
                              </span>
                              {item.type === 'remind'
                                ? '님이 할 일을 알림 보냈어요 🔔'
                                : `님이 ${item.emoji || '👏'} 반응을 남겼어요`}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              "{item.todo_title}"
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() => handleDismissInteraction(item.id)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-zinc-600 text-[11px] font-medium hover:bg-stone-100 shrink-0"
                        >
                          확인
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {incomingRequestProfiles.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-zinc-500">
                      받은 팔로우 요청 ({incomingRequestProfiles.length})
                    </p>
                    {incomingRequestProfiles.map(({ follower_id, profile }) => (
                      <div
                        key={follower_id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50"
                      >
                        <button
                          type="button"
                          onClick={() => openUserProfileModal(profile)}
                          className="flex items-center gap-2.5 min-w-0 text-left group"
                        >
                          <div className="w-8 h-8 rounded-full bg-stone-200 group-hover:bg-zinc-900 group-hover:text-white transition flex items-center justify-center text-xs font-bold text-zinc-700 shrink-0">
                            {profile.name?.[0] || 'U'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-zinc-800 group-hover:underline truncate">
                              {profile.name}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {profile.handle} · 팔로우 요청
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() =>
                              handleRespondFollowRequest(follower_id, true)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800"
                          >
                            수락
                          </button>
                          <button
                            onClick={() =>
                              handleRespondFollowRequest(follower_id, false)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 text-zinc-600 text-xs font-medium hover:bg-stone-100"
                          >
                            거절
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {acceptedNotificationProfiles.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-zinc-500">
                      팔로우 수락됨 ({acceptedNotificationProfiles.length})
                    </p>
                    {acceptedNotificationProfiles.map(({ following_id, profile }) => (
                      <div
                        key={following_id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50 border border-stone-200/70"
                      >
                        <button
                          type="button"
                          onClick={() => openUserProfileModal(profile)}
                          className="flex items-center gap-2.5 min-w-0 text-left group"
                        >
                          <div className="w-8 h-8 rounded-full bg-zinc-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                            {profile.name?.[0] || 'U'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs text-zinc-700 truncate group-hover:underline">
                              <span className="font-bold text-zinc-900">
                                {profile.name}
                              </span>
                              님이 요청을 수락했어요
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {profile.handle} · 함께 보기 가능
                            </p>
                          </div>
                        </button>

                        <button
                          onClick={() =>
                            handleDismissAcceptedNotification(following_id)
                          }
                          className="px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-zinc-600 text-[11px] font-medium hover:bg-stone-100 shrink-0"
                        >
                          확인
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {incomingRequestProfiles.length === 0 &&
                  acceptedNotificationProfiles.length === 0 &&
                  receivedInteractionProfiles.length === 0 && (
                    <p className="text-xs text-zinc-400 text-center py-8">
                      새로운 알림이 없습니다.
                    </p>
                  )}
              </div>
            </div>
          </div>
        )}

        {/* 모달 4: 오늘의 한 곡 검색 및 등록 */}
        {showSongModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-zinc-900">오늘의 한 곡</h3>
                  <p className="text-[11px] text-zinc-400">
                    {formatKoreanDate(selectedDate)}에 기억하고 싶은 노래를 골라보세요.
                  </p>
                </div>
                <button
                  onClick={() => setShowSongModal(false)}
                  className="text-xs text-zinc-400 hover:text-zinc-700"
                >
                  닫기
                </button>
              </div>

              {mySongForDate && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-stone-100/90 border border-stone-200/70">
                  <div className="flex items-center gap-2 min-w-0">
                    <Music className="w-3.5 h-3.5 text-zinc-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-zinc-900 truncate">
                        {mySongForDate.track_name}
                      </p>
                      <p className="text-[11px] text-zinc-500 truncate">
                        {mySongForDate.artist_name}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSong(mySongForDate.id)}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium text-rose-500 hover:bg-rose-50 shrink-0"
                  >
                    삭제
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={songQuery}
                  onChange={(e) => setSongQuery(e.target.value)}
                  placeholder="곡 제목 또는 아티스트 검색..."
                  autoFocus
                  className="w-full text-xs bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl pl-8 pr-8 py-2.5 outline-none transition"
                />
                {songQuery && (
                  <button
                    type="button"
                    onClick={() => setSongQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {!songQuery.trim() ? (
                  <p className="text-xs text-zinc-400 text-center py-8">
                    노래 제목이나 가수 이름을 입력해 주세요.
                  </p>
                ) : searchingSongs ? (
                  <div className="py-8 flex justify-center">
                    <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                  </div>
                ) : songResults.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-8">
                    검색 결과가 없습니다.
                  </p>
                ) : (
                  songResults.map((track) => (
                    <button
                      key={track.trackId}
                      type="button"
                      disabled={savingSong}
                      onClick={() => handleSelectSong(track)}
                      className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-stone-100 text-left transition disabled:opacity-50"
                    >
                      {track.artworkUrl60 ? (
                        <img
                          src={track.artworkUrl60}
                          alt={track.trackName}
                          className="w-9 h-9 rounded-lg object-cover shrink-0 bg-stone-200"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-stone-200 flex items-center justify-center shrink-0">
                          <Music className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-zinc-800 truncate">
                          {track.trackName}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {track.artistName}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* 모달 5: 디데이 설정 및 수정 */}
        {showDDayModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <form
              onSubmit={handleSaveDDay}
              className="bg-white rounded-2xl w-full max-w-xs p-5 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-zinc-900">디데이 설정</h3>
                  <p className="text-[11px] text-zinc-400">
                    중요한 목표나 기념일을 상단에 고정하세요.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDDayModal(false)}
                  className="text-xs text-zinc-400 hover:text-zinc-700"
                >
                  닫기
                </button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-600">
                    디데이 제목
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={ddayTitleInput}
                    onChange={(e) => setDdayTitleInput(e.target.value)}
                    placeholder="예: 시험, 여행, 프로젝트 마감"
                    autoFocus
                    className="w-full text-xs bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl px-3 py-2.5 outline-none transition"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-600">
                    목표 날짜
                  </label>
                  <input
                    type="date"
                    required
                    value={ddayDateInput}
                    onChange={(e) => setDdayDateInput(e.target.value)}
                    className="w-full text-xs border border-stone-200 rounded-xl px-3 py-2 outline-none focus:border-zinc-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                {myDDay ? (
                  <button
                    type="button"
                    onClick={handleDeleteDDay}
                    className="px-2.5 py-2 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-50 transition"
                  >
                    삭제
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDDayModal(false)}
                    className="px-3 py-2 rounded-xl text-xs font-medium text-zinc-500 hover:bg-stone-100"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={savingDDay}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {savingDDay ? '저장 중...' : '저장하기'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* 모달 6: 설정 (메인 / 계정 서브페이지 / 차단된 사용자 서브페이지) */}
        {showSettingsModal && myProfile && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl space-y-4 max-h-[88vh] overflow-y-auto">
              {settingsView === 'main' && (
                <>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-zinc-900">설정</h3>
                    <button
                      type="button"
                      onClick={() => setShowSettingsModal(false)}
                      className="text-xs text-zinc-400 hover:text-zinc-700"
                    >
                      닫기
                    </button>
                  </div>

                  {/* 아바타 + 핸들 + 팔로워/팔로잉 카운터 */}
                  <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-stone-50 border border-stone-100">
                    <div className="w-12 h-12 rounded-full bg-zinc-900 text-white text-base font-bold flex items-center justify-center shrink-0">
                      {myProfile.name?.[0] || 'U'}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-zinc-900 truncate">
                        {myProfile.name}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {myProfile.handle}
                      </p>

                      <div className="flex items-center gap-3 mt-1.5">
                        <button
                          type="button"
                          onClick={() => setProfileTab('followers')}
                          className={`text-xs transition ${profileTab === 'followers'
                            ? 'font-bold text-zinc-900'
                            : 'text-zinc-500 hover:text-zinc-800'
                            }`}
                        >
                          팔로워{' '}
                          <span className="font-bold text-zinc-900">
                            {followerProfiles.length}
                          </span>
                        </button>
                        <span className="text-zinc-300 text-xs">·</span>
                        <button
                          type="button"
                          onClick={() => setProfileTab('following')}
                          className={`text-xs transition ${profileTab === 'following'
                            ? 'font-bold text-zinc-900'
                            : 'text-zinc-500 hover:text-zinc-800'
                            }`}
                        >
                          팔로잉{' '}
                          <span className="font-bold text-zinc-900">
                            {followingProfiles.length}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 팔로워 / 팔로잉 리스트 탭 */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 p-1 bg-stone-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setProfileTab('followers')}
                        className={`py-1.5 text-xs font-semibold rounded-lg transition ${profileTab === 'followers'
                          ? 'bg-white text-zinc-900 shadow-2xs'
                          : 'text-zinc-500 hover:text-zinc-800'
                          }`}
                      >
                        팔로워 {followerProfiles.length}
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfileTab('following')}
                        className={`py-1.5 text-xs font-semibold rounded-lg transition ${profileTab === 'following'
                          ? 'bg-white text-zinc-900 shadow-2xs'
                          : 'text-zinc-500 hover:text-zinc-800'
                          }`}
                      >
                        팔로잉 {followingProfiles.length}
                      </button>
                    </div>

                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {profileTab === 'followers' ? (
                        followerProfiles.length === 0 ? (
                          <p className="text-xs text-zinc-400 text-center py-5">
                            아직 팔로워가 없습니다.
                          </p>
                        ) : (
                          followerProfiles.map((user) => (
                            <button
                              key={user.id}
                              type="button"
                              onClick={() => openUserProfileModal(user)}
                              className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-stone-50/80 hover:bg-stone-100 text-left transition group"
                            >
                              <div className="w-7 h-7 rounded-full bg-stone-200 group-hover:bg-zinc-900 group-hover:text-white transition flex items-center justify-center text-xs font-bold text-zinc-700 shrink-0">
                                {user.name?.[0] || 'U'}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-zinc-800 group-hover:underline truncate">
                                  {user.name}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {user.handle}
                                </p>
                              </div>
                            </button>
                          ))
                        )
                      ) : followingProfiles.length === 0 ? (
                        <p className="text-xs text-zinc-400 text-center py-5">
                          아직 팔로잉 중인 친구가 없습니다.
                        </p>
                      ) : (
                        followingProfiles.map((user) => (
                          <button
                            key={user.id}
                            type="button"
                            onClick={() => openUserProfileModal(user)}
                            className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-stone-50/80 hover:bg-stone-100 text-left transition group"
                          >
                            <div className="w-7 h-7 rounded-full bg-stone-200 group-hover:bg-zinc-900 group-hover:text-white transition flex items-center justify-center text-xs font-bold text-zinc-700 shrink-0">
                              {user.name?.[0] || 'U'}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-zinc-800 group-hover:underline truncate">
                                {user.name}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate">
                                {user.handle}
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* 친구 초대 링크 공유 카드 */}
                  <div className="p-3 rounded-2xl bg-stone-50 border border-stone-200/70 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 text-zinc-600" />
                        친구 초대 링크
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        링크로 접속 시 바로 팔로우 신청
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={myInviteUrl}
                        onFocus={(e) => e.target.select()}
                        className="flex-1 text-[11px] text-zinc-500 bg-white border border-stone-200 rounded-xl px-2.5 py-2 outline-none truncate"
                      />
                      <button
                        type="button"
                        onClick={handleCopyInviteLink}
                        className="px-3 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition shrink-0 whitespace-nowrap"
                      >
                        {copiedInvite ? '복사됨 ✓' : '링크 복사'}
                      </button>
                    </div>
                  </div>

                  {/* 계정 & 차단된 사용자 메뉴 */}
                  <div className="rounded-2xl bg-stone-50 border border-stone-200/70 divide-y divide-stone-200/70 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setSettingsView('account')}
                      className="w-full px-3.5 py-3 flex items-center justify-between hover:bg-stone-100/80 transition text-left"
                    >
                      <span className="flex items-center gap-2 text-xs font-semibold text-zinc-800">
                        <User className="w-3.5 h-3.5 text-zinc-500" />
                        계정
                      </span>
                      <ChevronRight className="w-4 h-4 text-zinc-400" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (myUserId) refreshBlocks(myUserId);
                        setSettingsView('blocked');
                      }}
                      className="w-full px-3.5 py-3 flex items-center justify-between hover:bg-stone-100/80 transition text-left"
                    >
                      <span className="flex items-center gap-2 text-xs font-semibold text-zinc-800">
                        <Ban className="w-3.5 h-3.5 text-zinc-500" />
                        차단된 사용자
                      </span>
                      <span className="flex items-center gap-1.5">
                        {blockedUserIds.length > 0 && (
                          <span className="text-[11px] font-semibold text-zinc-500 bg-stone-200/80 px-1.5 py-0.5 rounded-full">
                            {blockedUserIds.length}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-zinc-400" />
                      </span>
                    </button>
                  </div>

                  {/* 로그아웃 버튼 */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-rose-50 text-zinc-600 hover:text-rose-600 text-xs font-semibold transition flex items-center justify-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      로그아웃
                    </button>
                  </div>
                </>
              )}

              {settingsView === 'account' && (
                <>
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setSettingsView('main')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 hover:text-zinc-900"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      계정
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSettingsModal(false)}
                      className="text-xs text-zinc-400 hover:text-zinc-700"
                    >
                      닫기
                    </button>
                  </div>

                  <form
                    onSubmit={handleSaveProfile}
                    className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/70 space-y-2"
                  >
                    <label className="block text-xs font-bold text-zinc-800">
                      닉네임 변경
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        maxLength={20}
                        value={editNicknameInput}
                        onChange={(e) => setEditNicknameInput(e.target.value)}
                        placeholder="새 닉네임 입력"
                        className="flex-1 text-xs bg-white border border-stone-200 focus:border-zinc-900 rounded-xl px-3 py-2.5 outline-none transition"
                      />
                      <button
                        type="submit"
                        disabled={
                          savingProfile ||
                          !editNicknameInput.trim() ||
                          editNicknameInput.trim() === myProfile.name
                        }
                        className="px-3.5 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-40 transition shrink-0"
                      >
                        {savingProfile ? '저장 중' : '변경'}
                      </button>
                    </div>
                  </form>

                  <form
                    onSubmit={handleChangePassword}
                    className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/70 space-y-2.5"
                  >
                    <label className="block text-xs font-bold text-zinc-800">
                      비밀번호 변경
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      placeholder="새 비밀번호 (6자 이상)"
                      className="w-full text-xs bg-white border border-stone-200 focus:border-zinc-900 rounded-xl px-3 py-2.5 outline-none transition"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="새 비밀번호 확인"
                      className="w-full text-xs bg-white border border-stone-200 focus:border-zinc-900 rounded-xl px-3 py-2.5 outline-none transition"
                    />
                    <button
                      type="submit"
                      disabled={
                        savingPassword ||
                        newPasswordInput.length < 6 ||
                        newPasswordInput !== confirmPasswordInput
                      }
                      className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-40 transition"
                    >
                      {savingPassword ? '변경 중...' : '비밀번호 변경하기'}
                    </button>
                  </form>

                  {/* 회원탈퇴 */}
                  <div className="pt-4 mt-4 border-t border-zinc-100">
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
                </>
              )}

              {settingsView === 'deleteConfirm' && (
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
              )}

              {settingsView === 'blocked' && (
                <>
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setSettingsView('main')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 hover:text-zinc-900"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      차단된 사용자
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSettingsModal(false)}
                      className="text-xs text-zinc-400 hover:text-zinc-700"
                    >
                      닫기
                    </button>
                  </div>

                  <p className="text-[11px] text-zinc-400">
                    차단을 해제하더라도 이전에 끊어진 팔로우 관계는 자동으로 복구되지 않습니다.
                  </p>

                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {blockedUsersList.length === 0 ? (
                      <div className="py-10 text-center">
                        <p className="text-xs text-zinc-400">
                          차단된 사용자가 없습니다.
                        </p>
                      </div>
                    ) : (
                      blockedUsersList.map((user) => (
                        <div
                          key={user.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-stone-50 border border-stone-200/70"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-stone-200 text-zinc-700 flex items-center justify-center text-xs font-bold shrink-0">
                              {user.name?.[0] || 'U'}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-zinc-800 truncate">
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
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-zinc-700 text-[11px] font-semibold transition shrink-0 disabled:opacity-50"
                          >
                            {unblockingUserId === user.id
                              ? '해제 중'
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

        {/* 모달 7: 상대방 프로필 & 언팔로우 · 팔로워 삭제 · 신고하기 · 차단하기 */}
        {selectedUserProfile && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-xs p-5 shadow-xl space-y-4">
              {userModalView === 'profile' && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-500">
                      사용자 프로필
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedUserProfile(null)}
                      className="text-xs text-zinc-400 hover:text-zinc-700"
                    >
                      닫기
                    </button>
                  </div>

                  <div className="flex flex-col items-center text-center space-y-2 pt-1">
                    <div className="w-14 h-14 rounded-full bg-zinc-900 text-white text-xl font-bold flex items-center justify-center">
                      {selectedUserProfile.name?.[0] || 'U'}
                    </div>
                    <div>
                      <h4 className="text-base font-bold text-zinc-900">
                        {selectedUserProfile.name}
                      </h4>
                      <p className="text-xs text-zinc-400">
                        {selectedUserProfile.handle}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 pt-1 text-xs text-zinc-500">
                      <span>
                        팔로워{' '}
                        <strong className="text-zinc-900 font-bold">
                          {selectedUserCounts.loading
                            ? '-'
                            : selectedUserCounts.followers}
                        </strong>
                      </span>
                      <span className="text-zinc-300">·</span>
                      <span>
                        팔로잉{' '}
                        <strong className="text-zinc-900 font-bold">
                          {selectedUserCounts.loading
                            ? '-'
                            : selectedUserCounts.following}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    {isFollowingSelectedUser ? (
                      <button
                        type="button"
                        disabled={processingUserAction}
                        onClick={handleUnfollowTargetUser}
                        className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200/80 text-zinc-800 text-xs font-semibold transition disabled:opacity-50"
                      >
                        언팔로우
                      </button>
                    ) : outgoingFollows.some(
                        (f) => f.following_id === selectedUserProfile.id && f.status === "pending"
                      ) ? (
                      <button
                        type="button"
                        disabled={processingUserAction}
                        onClick={() => handleFollowAction(selectedUserProfile.id)}
                        className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200/80 text-zinc-600 text-xs font-semibold transition disabled:opacity-50"
                      >
                        요청됨
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={processingUserAction}
                        onClick={() => handleFollowAction(selectedUserProfile.id)}
                        className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition disabled:opacity-50"
                      >
                        팔로우
                      </button>
                    )}

                    {isSelectedUserFollowingMe && (
                      <button
                        type="button"
                        disabled={processingUserAction}
                        onClick={handleRemoveFollowerUser}
                        className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200/80 text-zinc-800 text-xs font-semibold transition disabled:opacity-50"
                      >
                        팔로워 삭제
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setUserModalView('report')}
                      className="w-full py-2.5 rounded-xl bg-stone-50 hover:bg-amber-50 text-zinc-700 hover:text-amber-700 text-xs font-semibold transition flex items-center justify-center gap-1.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      신고하기
                    </button>

                    <button
                      type="button"
                      onClick={() => setUserModalView('blockConfirm')}
                      className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition flex items-center justify-center gap-1.5"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      차단하기
                    </button>
                  </div>
                </>
              )}

              {userModalView === 'report' && (
                <form onSubmit={handleSubmitReport} className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-zinc-900">
                      {selectedUserProfile.name}님 신고하기
                    </h4>
                    <button
                      type="button"
                      onClick={() => setUserModalView('profile')}
                      className="text-xs text-zinc-400 hover:text-zinc-700"
                    >
                      뒤로
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-zinc-600">
                      신고 사유 선택
                    </label>
                    <div className="space-y-1">
                      {REPORT_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setReportCategory(cat)}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium border transition ${reportCategory === cat
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-stone-50 text-zinc-700 border-transparent hover:bg-stone-100'
                            }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-zinc-600">
                      상세 내용{' '}
                      {reportCategory === '기타 (직접 입력)'
                        ? '(필수)'
                        : '(선택)'}
                    </label>
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      placeholder="신고 사유를 자세히 적어주세요."
                      className="w-full text-xs bg-stone-100/80 border border-transparent focus:border-zinc-300 focus:bg-white rounded-xl p-2.5 outline-none resize-none transition"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setUserModalView('profile')}
                      className="px-3 py-2 rounded-xl text-xs font-medium text-zinc-500 hover:bg-stone-100"
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      disabled={submittingReport}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {submittingReport ? '접수 중...' : '신고 접수'}
                    </button>
                  </div>
                </form>
              )}

              {userModalView === 'blockConfirm' && (
                <div className="space-y-4">
                  <div className="space-y-1.5 text-center pt-1">
                    <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                      <Ban className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-bold text-zinc-900">
                      {selectedUserProfile.name}님을 차단할까요?
                    </h4>
                    <p className="text-xs text-zinc-500 leading-relaxed">
                      차단하면 서로의 팔로우가 즉시 해제되며 검색과 함께 보기에서 서로 보이지 않게 됩니다.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setUserModalView('profile')}
                      className="flex-1 py-2.5 rounded-xl bg-stone-100 text-zinc-600 text-xs font-semibold hover:bg-stone-200/80 transition"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={processingUserAction}
                      onClick={handleBlockTargetUser}
                      className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 transition"
                    >
                      {processingUserAction ? '처리 중...' : '차단하기'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 모달 8: 스냅샷 미리보기 & 옵션 설정 & 저장 */}
        {showSnapshotModal && myProfile && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-zinc-900">스냅샷 저장</h3>
                  <p className="text-[11px] text-zinc-400">
                    옵션을 선택하고 오늘의 기록 카드를 이미지로 저장하세요.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSnapshotModal(false)}
                  className="text-xs text-zinc-400 hover:text-zinc-700"
                >
                  닫기
                </button>
              </div>

              {/* 실시간 스냅샷 카드 미리보기 */}
              <div className="bg-stone-100/90 rounded-2xl p-4 flex justify-center border border-stone-200/70">
                {snapshotPreviewUrl ? (
                  <img
                    src={snapshotPreviewUrl}
                    alt="스냅샷 미리보기"
                    className="w-60 max-w-full h-auto shadow-sm bg-white"
                  />
                ) : (
                  <div className="py-16">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                  </div>
                )}
              </div>

              {/* 사용자 커스터마이징 옵션 3가지 */}
              <div className="space-y-2 rounded-2xl bg-stone-50 border border-stone-200/70 p-3">
                {/* 1) 아이디 vs 닉네임 선택 */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-700">
                    표시 이름
                  </span>
                  <div className="grid grid-cols-2 p-0.5 bg-stone-200/80 rounded-lg text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setSnapshotIdentityMode('handle')}
                      className={`px-2.5 py-1 rounded-md transition ${snapshotIdentityMode === 'handle'
                        ? 'bg-white text-zinc-900 shadow-2xs'
                        : 'text-zinc-500 hover:text-zinc-800'
                        }`}
                    >
                      아이디
                    </button>
                    <button
                      type="button"
                      onClick={() => setSnapshotIdentityMode('name')}
                      className={`px-2.5 py-1 rounded-md transition ${snapshotIdentityMode === 'name'
                        ? 'bg-white text-zinc-900 shadow-2xs'
                        : 'text-zinc-500 hover:text-zinc-800'
                        }`}
                    >
                      닉네임
                    </button>
                  </div>
                </div>

                {/* 2) 디데이 포함 여부 (디데이를 등록한 경우에만 활성 표시) */}
                {myDDay && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-200/60">
                    <span className="text-xs font-semibold text-zinc-700">
                      디데이 포함 ({myDDay.title})
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={snapshotIncludeDDay}
                      onClick={() => setSnapshotIncludeDDay((prev) => !prev)}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 ${snapshotIncludeDDay ? 'bg-zinc-900' : 'bg-stone-300'
                        }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white transition-transform ${snapshotIncludeDDay ? 'translate-x-4' : 'translate-x-0'
                          }`}
                      />
                    </button>
                  </div>
                )}

                {/* 3) '나만 보기' 할 일 포함 여부 (달성률 실시간 연동) */}
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-200/60">
                  <div>
                    <p className="text-xs font-semibold text-zinc-700">
                      ‘나만 보기’ 할 일 포함
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      달성률도 선택된 할 일 기준으로 자동 계산됩니다
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={snapshotIncludePrivate}
                    onClick={() => setSnapshotIncludePrivate((prev) => !prev)}
                    className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${snapshotIncludePrivate ? 'bg-zinc-900' : 'bg-stone-300'
                      }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform ${snapshotIncludePrivate ? 'translate-x-4' : 'translate-x-0'
                        }`}
                    />
                  </button>
                </div>
              </div>

              {/* 저장하기 버튼 */}
              <button
                type="button"
                onClick={handleDownloadSnapshot}
                className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                이미지로 저장하기
              </button>
            </div>
          </div>
        )}

        {/* 토스트 메시지 */}
        {toastMessage && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-zinc-900 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg z-50 whitespace-nowrap">
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}