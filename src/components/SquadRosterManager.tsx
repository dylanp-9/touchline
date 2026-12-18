"use client";

import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import {
  UserPlus,
  ShieldCheck,
  Coins,
  Gavel,
  Clock,
  Pencil,
  Trash2,
  X,
  Sparkles,
  KeyRound,
  Check,
  UserCheck,
  Copy,
  Share2,
  ChevronDown,
  Rows3,
  LayoutList,
  BadgeCheck,
  Filter,
  Wrench,
  GitMerge,
  Shirt,
  Plus,
  Minus,
  Building2,
} from "lucide-react";
import {
  addSquadMemberAction,
  approveSquadClaimAction,
  assignKitBagHolderAction,
  logGkTurnAction,
  mergeSquadMembersAction,
  pullClubMemberToTeamAction,
  rejectSquadClaimAction,
  removeSquadMemberAction,
  resetSquadMemberLoginAction,
  toggleGkRotationExcludedAction,
  updateSquadMemberAction,
  updateTeamSquadToolsAction,
} from "@/app/actions/squad";
import { generatePlayerPasswordResetLinkAction } from "@/app/actions/password-reset";
import { derivePositionGroup } from "@/lib/formats";
import { formatPence, formatPlayerBalance } from "@/lib/money";
import { getPrimaryPlayerName, hasDistinctNickname } from "@/lib/names";
import {
  DEFAULT_TEAM_STAT_CONFIG,
  type TeamStatConfig,
} from "@/lib/stat-config";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { InviteShareCard } from "@/components/InviteShareCard";
import type {
  ClaimStatus,
  FeeExemptionType,
  KitPattern,
  MemberType,
  PositionGroup,
  SquadRole,
} from "@prisma/client";

export interface PlayerStatSummary {
  apps: number;
  goals: number;
  assists: number;
  motm: number;
}

export interface SquadMemberRow {
  id: string;
  userId: string | null;
  claimStatus: ClaimStatus;
  claimedByName: string | null;
  claimedByEmail: string | null;
  displayName: string;
  nickname: string | null;
  email: string | null;
  phone: string | null;
  shirtNumber: number | null;
  preferredGroup: PositionGroup;
  preferredSlot: string;
  role: SquadRole;
  isTreasurer: boolean;
  isFineMaster: boolean;
  memberType: MemberType;
  feeExemptionType: FeeExemptionType;
  seasonSubTierId: string | null;
  seasonSubTierName: string | null;
  seasonSubTierAmountPence: number | null;
  balancePence: number;
  gkTurnsCount: number;
  lastGkAt: string | null;
  gkRotationExcluded: boolean;
  stats?: PlayerStatSummary;
}

export interface ClubCandidateRow {
  sourceMemberId: string;
  userId: string | null;
  displayName: string;
  nickname: string | null;
  shirtNumber: number | null;
  preferredGroup: PositionGroup;
  preferredSlot: string;
  isClaimed: boolean;
  sourceTeamName: string;
  sourceTeamFormatBadge: string;
}

export interface SubTierOption {
  id: string;
  name: string;
  amountPence: number;
  exemptWeeklyMatchFee: boolean;
}

const SLOT_OPTIONS = [
  { group: "GK", slots: ["GK"] },
  { group: "DEF", slots: ["LB", "LCB", "CB", "RCB", "RB", "LWB", "RWB"] },
  { group: "MID", slots: ["CDM", "LCM", "CM", "RCM", "LM", "RM", "CAM"] },
  { group: "FWD", slots: ["LW", "RW", "LST", "ST", "RST", "CF"] },
];

const EXEMPTION_LABELS: Record<FeeExemptionType, string> = {
  STANDARD: "Standard Rate",
  GK_FREE: "GK Plays Free (£0)",
  CONCESSION: "Student / Concession",
  GUEST_RATE: "Guest / Ringer Rate",
  ALL_IN_EXEMPT: "All-In Pass (Exempt)",
};

export function SquadRosterManager({
  teamId,
  teamSlug,
  teamName,
  teamFormat = "ELEVEN_A_SIDE",
  inviteToken,
  unclaimedCount = 0,
  primaryKitHex,
  secondaryKitHex,
  kitPattern = "SOLID",
  members,
  clubTeamCount = 1,
  clubCandidates = [],
  enableGkRotation = false,
  enableKitBagTracker = false,
  kitBagHolderMemberId = null,
  kitBagUpdatedAt = null,
  subTiers,
  statConfig = DEFAULT_TEAM_STAT_CONFIG,
  canManage,
  canEditFinances,
  currentUserId,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  teamFormat?: string;
  inviteToken: string;
  unclaimedCount?: number;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern?: KitPattern;
  members: SquadMemberRow[];
  clubTeamCount?: number;
  clubCandidates?: ClubCandidateRow[];
  enableGkRotation?: boolean;
  enableKitBagTracker?: boolean;
  kitBagHolderMemberId?: string | null;
  kitBagUpdatedAt?: string | null;
  subTiers: SubTierOption[];
  statConfig?: TeamStatConfig;
  canManage: boolean;
  canEditFinances: boolean;
  currentUserId: string;
}) {
  const isSmallSided =
    teamFormat === "FIVE_A_SIDE" ||
    teamFormat === "SIX_A_SIDE" ||
    teamFormat === "SEVEN_A_SIDE";
  const showClubPoolTab = clubTeamCount >= 2 || clubCandidates.length > 0;
  const [localMembers, setLocalMembers] = useState<SquadMemberRow[]>(members);
  useEffect(() => {
    setLocalMembers((prev) => {
      const pendingOptimistic = prev.filter((m) => m.id.startsWith("temp-"));
      return pendingOptimistic.length > 0
        ? [...members, ...pendingOptimistic]
        : members;
    });
  }, [members]);

  const [addFeedback, setAddFeedback] = useState<{
    error?: string;
    success?: string;
  } | null>(null);
  const [pendingAddCount, setPendingAddCount] = useState(0);
  const isAdding = pendingAddCount > 0;
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [addTab, setAddTab] = useState<"SQUAD" | "GUEST" | "CLUB">("SQUAD");
  const addMode: MemberType = addTab === "GUEST" ? "GUEST" : "SQUAD";
  const [addDisplayName, setAddDisplayName] = useState("");
  const [clubSearch, setClubSearch] = useState("");
  const [pullingMemberId, setPullingMemberId] = useState<string | null>(null);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [filterTab, setFilterTab] = useState<
    "ALL" | "GK" | "DEF" | "MID" | "FWD" | "GUEST" | "UNCLAIMED" | "PENDING"
  >("ALL");
  const [filterOpen, setFilterOpen] = useState(false);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  // Optional Team Tools state
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsPopoverRef = useRef<HTMLDivElement>(null);
  const [gkRotationEnabled, setGkRotationEnabled] = useState(enableGkRotation);
  const [kitBagEnabled, setKitBagEnabled] = useState(enableKitBagTracker);
  const [gkRotaOpen, setGkRotaOpen] = useState(false);
  const [gkUpdatingId, setGkUpdatingId] = useState<string | null>(null);
  const [localKitHolderId, setLocalKitHolderId] = useState<string | null>(
    kitBagHolderMemberId
  );
  const [localKitUpdatedAt, setLocalKitUpdatedAt] = useState<string | null>(
    kitBagUpdatedAt
  );
  const [kitPickerOpen, setKitPickerOpen] = useState(false);
  const kitPickerRef = useRef<HTMLDivElement>(null);
  const [copiedKitBagWa, setCopiedKitBagWa] = useState(false);

  // Merge duplicate profile state
  const [mergeTargetBySource, setMergeTargetBySource] = useState<
    Record<string, string>
  >({});
  const [confirmMergeSourceId, setConfirmMergeSourceId] = useState<
    string | null
  >(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [isMerging, setIsMerging] = useState(false);

  useEffect(() => {
    setGkRotationEnabled(enableGkRotation);
  }, [enableGkRotation]);
  useEffect(() => {
    setKitBagEnabled(enableKitBagTracker);
  }, [enableKitBagTracker]);
  useEffect(() => {
    setLocalKitHolderId(kitBagHolderMemberId);
  }, [kitBagHolderMemberId]);
  useEffect(() => {
    setLocalKitUpdatedAt(kitBagUpdatedAt);
  }, [kitBagUpdatedAt]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"compact" | "detailed">("compact");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!filterOpen && !toolsOpen && !kitPickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        filterOpen &&
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(e.target as Node)
      ) {
        setFilterOpen(false);
      }
      if (
        toolsOpen &&
        toolsPopoverRef.current &&
        !toolsPopoverRef.current.contains(e.target as Node)
      ) {
        setToolsOpen(false);
      }
      if (
        kitPickerOpen &&
        kitPickerRef.current &&
        !kitPickerRef.current.contains(e.target as Node)
      ) {
        setKitPickerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFilterOpen(false);
        setToolsOpen(false);
        setKitPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [filterOpen, toolsOpen, kitPickerOpen]);
  const [resetLinkByMember, setResetLinkByMember] = useState<
    Record<string, string>
  >({});
  const [copiedResetId, setCopiedResetId] = useState<string | null>(null);
  const [isGeneratingReset, startResetTransition] = useTransition();

  const handleGenerateResetLink = (memberId: string) => {
    startResetTransition(async () => {
      const res = await generatePlayerPasswordResetLinkAction(teamId, memberId);
      if (res.resetPath) {
        const origin =
          typeof window !== "undefined"
            ? window.location.origin
            : "http://localhost:3000";
        const fullUrl = `${origin}${res.resetPath}`;
        setResetLinkByMember((prev) => ({ ...prev, [memberId]: fullUrl }));
        try {
          await navigator.clipboard.writeText(fullUrl);
          setCopiedResetId(memberId);
          setTimeout(() => setCopiedResetId(null), 2500);
        } catch {
          // link is also shown inline so manager can copy manually if clipboard is blocked
        }
      }
    });
  };

  const handleAddSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);

    const displayName = String(formData.get("displayName") ?? "").trim();
    if (!displayName) return;

    const memberType = (String(formData.get("memberType") ?? "SQUAD") ||
      "SQUAD") as MemberType;
    const nicknameRaw = String(formData.get("nickname") ?? "").trim();
    const nickname = nicknameRaw || null;
    const rawShirt = String(formData.get("shirtNumber") ?? "").trim();
    const parsedShirt = rawShirt ? parseInt(rawShirt, 10) : null;
    const shirtNumber = Number.isNaN(parsedShirt ?? NaN) ? null : parsedShirt;
    const defaultSlot = isSmallSided ? "MID" : "CM";
    const preferredSlot =
      String(formData.get("preferredSlot") ?? defaultSlot).trim() || defaultSlot;
    const preferredGroup = derivePositionGroup(preferredSlot);
    const isTreasurer = formData.get("isTreasurer") === "on";
    const isFineMaster = formData.get("isFineMaster") === "on";
    const isCoManager = formData.get("isCoManager") === "on";
    const role: SquadRole = isCoManager
      ? "MANAGER"
      : isTreasurer
      ? "TREASURER"
      : isFineMaster
      ? "FINE_MASTER"
      : "PLAYER";
    const defaultExemption: FeeExemptionType =
      memberType === "GUEST" ? "GUEST_RATE" : "STANDARD";
    const feeExemptionType = (String(
      formData.get("feeExemptionType") ?? defaultExemption
    ) || defaultExemption) as FeeExemptionType;

    const seasonSubTierId =
      memberType === "SQUAD"
        ? String(formData.get("seasonSubTierId") ?? "").trim() || null
        : null;
    const matchedTier = seasonSubTierId
      ? subTiers.find((t) => t.id === seasonSubTierId) ?? null
      : null;
    const postSeasonSubNow =
      memberType === "SQUAD" && formData.get("postSeasonSubNow") === "on";
    const optimisticBalance =
      postSeasonSubNow && matchedTier && matchedTier.amountPence > 0
        ? -matchedTier.amountPence
        : 0;

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticRow: SquadMemberRow = {
      id: tempId,
      userId: null,
      claimStatus: "UNCLAIMED",
      claimedByName: null,
      claimedByEmail: null,
      displayName,
      nickname,
      email: null,
      phone: null,
      shirtNumber,
      preferredGroup,
      preferredSlot,
      role,
      isTreasurer,
      isFineMaster,
      memberType,
      feeExemptionType,
      seasonSubTierId: matchedTier?.id ?? null,
      seasonSubTierName: matchedTier?.name ?? null,
      seasonSubTierAmountPence: matchedTier?.amountPence ?? null,
      balancePence: optimisticBalance,
      gkTurnsCount: 0,
      lastGkAt: null,
      gkRotationExcluded: false,
    };

    // Reset & refocus immediately so back-to-back entries never stall
    form.reset();
    setAddDisplayName("");
    nameInputRef.current?.focus();

    setAddFeedback(null);
    setLocalMembers((prev) => [...prev, optimisticRow]);
    setPendingAddCount((c) => c + 1);

    try {
      const res = await addSquadMemberAction(null, formData);
      if (res.error) {
        setLocalMembers((prev) => prev.filter((m) => m.id !== tempId));
        setAddFeedback({ error: res.error });
      } else if (res.player) {
        const createdPlayer = res.player;
        setLocalMembers((prev) => {
          const alreadyExists = prev.some((m) => m.id === createdPlayer.id);
          if (alreadyExists) {
            return prev.filter((m) => m.id !== tempId);
          }
          return prev.map((m) => (m.id === tempId ? createdPlayer : m));
        });
        setAddFeedback({ success: res.success });
      } else {
        setLocalMembers((prev) => prev.filter((m) => m.id !== tempId));
      }
    } catch {
      setLocalMembers((prev) => prev.filter((m) => m.id !== tempId));
      setAddFeedback({ error: "Failed to add player. Please try again." });
    } finally {
      setPendingAddCount((c) => Math.max(0, c - 1));
    }
  };

  const [optimisticMembers, setOptimisticClaim] = useOptimistic(
    localMembers,
    (
      state,
      update: { memberId: string; decision: "approve" | "reject" }
    ) =>
      state.map((m) =>
        m.id === update.memberId
          ? update.decision === "approve"
            ? { ...m, claimStatus: "APPROVED" as ClaimStatus }
            : {
                ...m,
                userId: null,
                claimStatus: "UNCLAIMED" as ClaimStatus,
                claimedByName: null,
                claimedByEmail: null,
              }
          : m
      )
  );
  const [pendingClaimId, setPendingClaimId] = useState<string | null>(null);
  const [, startClaimTransition] = useTransition();

  const handleClaimDecision = (
    memberId: string,
    decision: "approve" | "reject"
  ) => {
    setPendingClaimId(memberId);
    const fd = new FormData();
    fd.set("teamId", teamId);
    fd.set("teamSlug", teamSlug);
    fd.set("memberId", memberId);
    startClaimTransition(async () => {
      setOptimisticClaim({ memberId, decision });
      try {
        if (decision === "approve") {
          await approveSquadClaimAction(fd);
        } else {
          await rejectSquadClaimAction(fd);
        }
      } finally {
        setPendingClaimId((cur) => (cur === memberId ? null : cur));
      }
    });
  };

  const handlePullClubMember = async (candidate: ClubCandidateRow) => {
    setPullingMemberId(candidate.sourceMemberId);
    setAddFeedback(null);
    try {
      const res = await pullClubMemberToTeamAction({
        teamId,
        teamSlug,
        sourceMemberId: candidate.sourceMemberId,
      });
      if (res.error) {
        setAddFeedback({ error: res.error });
      } else if (res.player) {
        const added = res.player;
        setLocalMembers((prev) =>
          prev.some((m) => m.id === added.id) ? prev : [...prev, added]
        );
        setAddFeedback({ success: res.success });
      }
    } catch {
      setAddFeedback({ error: "Failed to add player from club." });
    } finally {
      setPullingMemberId(null);
    }
  };

  const handleToggleTool = async (
    tool: "gkRotation" | "kitBag",
    nextVal: boolean
  ) => {
    if (tool === "gkRotation") {
      setGkRotationEnabled(nextVal);
      await updateTeamSquadToolsAction({
        teamId,
        teamSlug,
        enableGkRotation: nextVal,
      });
    } else {
      setKitBagEnabled(nextVal);
      await updateTeamSquadToolsAction({
        teamId,
        teamSlug,
        enableKitBagTracker: nextVal,
      });
    }
  };

  const handleLogGkTurn = async (memberId: string, delta: number) => {
    setGkUpdatingId(memberId);
    setLocalMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const nextCount =
          delta === 0 ? 0 : Math.max(0, m.gkTurnsCount + delta);
        const nextLastGkAt =
          delta > 0
            ? new Date().toISOString()
            : nextCount === 0
            ? null
            : m.lastGkAt;
        return { ...m, gkTurnsCount: nextCount, lastGkAt: nextLastGkAt };
      })
    );
    try {
      const res = await logGkTurnAction({ teamId, teamSlug, memberId, delta });
      if (typeof res.gkTurnsCount === "number") {
        setLocalMembers((prev) =>
          prev.map((m) =>
            m.id === memberId
              ? {
                  ...m,
                  gkTurnsCount: res.gkTurnsCount!,
                  lastGkAt: res.lastGkAt ?? null,
                }
              : m
          )
        );
      }
    } finally {
      setGkUpdatingId(null);
    }
  };

  const handleToggleGkExcluded = async (
    memberId: string,
    excluded: boolean
  ) => {
    setGkUpdatingId(memberId);
    setLocalMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, gkRotationExcluded: excluded } : m
      )
    );
    try {
      await toggleGkRotationExcludedAction({
        teamId,
        teamSlug,
        memberId,
        excluded,
      });
    } finally {
      setGkUpdatingId(null);
    }
  };

  const handleAssignKitBag = async (memberId: string | null) => {
    setKitPickerOpen(false);
    setLocalKitHolderId(memberId);
    setLocalKitUpdatedAt(memberId ? new Date().toISOString() : null);
    const res = await assignKitBagHolderAction({ teamId, teamSlug, memberId });
    if (!res.error) {
      setLocalKitHolderId(res.kitBagHolderMemberId ?? null);
      setLocalKitUpdatedAt(res.kitBagUpdatedAt ?? null);
    }
  };

  const handleMergeMembers = async (sourceMemberId: string) => {
    const targetMemberId = mergeTargetBySource[sourceMemberId];
    if (!targetMemberId) return;
    setIsMerging(true);
    setMergeError(null);
    try {
      const res = await mergeSquadMembersAction({
        teamId,
        teamSlug,
        sourceMemberId,
        targetMemberId,
      });
      if (res.error) {
        setMergeError(res.error);
      } else {
        setLocalMembers((prev) => prev.filter((m) => m.id !== sourceMemberId));
        setConfirmMergeSourceId(null);
        setEditingId(null);
      }
    } catch {
      setMergeError("Failed to merge profiles. Please try again.");
    } finally {
      setIsMerging(false);
    }
  };

  const pendingMembers = optimisticMembers.filter(
    (m) => m.userId !== null && m.claimStatus === "PENDING"
  );

  // Remaining sibling club candidates not yet on this team
  const existingUserIds = new Set(
    optimisticMembers
      .filter((m) => m.userId !== null)
      .map((m) => m.userId as string)
  );
  const existingNamesLower = new Set(
    optimisticMembers.map((m) => m.displayName.trim().toLowerCase())
  );
  const availableClubCandidates = clubCandidates.filter((c) => {
    if (c.userId && existingUserIds.has(c.userId)) return false;
    if (!c.userId && existingNamesLower.has(c.displayName.trim().toLowerCase()))
      return false;
    if (clubSearch.trim()) {
      const q = clubSearch.trim().toLowerCase();
      return (
        c.displayName.toLowerCase().includes(q) ||
        (c.nickname ?? "").toLowerCase().includes(q) ||
        c.sourceTeamName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // GK Rotation ordering: active SQUAD non-excluded, lowest count -> oldest/null lastGkAt -> displayName
  const gkSquadMembers = optimisticMembers.filter(
    (m) => m.memberType === "SQUAD"
  );
  const gkEligibleSorted = gkSquadMembers
    .filter((m) => !m.gkRotationExcluded)
    .sort((a, b) => {
      if (a.gkTurnsCount !== b.gkTurnsCount) {
        return a.gkTurnsCount - b.gkTurnsCount;
      }
      const aTime = a.lastGkAt ? new Date(a.lastGkAt).getTime() : 0;
      const bTime = b.lastGkAt ? new Date(b.lastGkAt).getTime() : 0;
      if (aTime !== bTime) return aTime - bTime;
      return a.displayName.localeCompare(b.displayName);
    });
  const gkExcludedMembers = gkSquadMembers
    .filter((m) => m.gkRotationExcluded)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const gkUpNext = gkEligibleSorted[0] ?? null;

  const kitBagHolder =
    optimisticMembers.find((m) => m.id === localKitHolderId) ?? null;
  const kitBagDateLabel = localKitUpdatedAt
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
      }).format(new Date(localKitUpdatedAt))
    : null;

  const filteredMembers = optimisticMembers.filter((m) => {
    if (filterTab === "ALL") return true;
    if (filterTab === "GUEST") return m.memberType === "GUEST";
    if (filterTab === "PENDING")
      return m.userId !== null && m.claimStatus === "PENDING";
    if (filterTab === "UNCLAIMED")
      return m.memberType === "SQUAD" && m.userId === null;
    return m.preferredGroup === filterTab;
  });

  return (
    <div className="space-y-4">
      {/* Top Action Bar: Invite / Claim Link & + Add Player */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowInviteModal(true)}
          className="press inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#111114] px-4 py-2 text-xs font-bold text-white transition hover:border-white/[0.24]"
        >
          <Share2 className="h-3.5 w-3.5 text-zinc-300" />
          Invite / Claim Link
          {unclaimedCount > 0 && (
            <span className="num rounded-sm bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200">
              {unclaimedCount}
            </span>
          )}
        </button>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setAddFeedback(null);
              setShowAddModal(true);
            }}
            className="press inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Player
          </button>
        )}
      </div>

      {/* Manager Approval Queue for Pending Account Claims */}
      {canManage && pendingMembers.length > 0 && (
        <div className="rounded-lg border border-amber-500/35 bg-[#111114] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white">
                Pending Squad Claim Approvals ({pendingMembers.length})
              </h2>
            </div>
            <span className="text-xs text-zinc-400">
              Approve players so they can view lineups, RSVP, and manage fees
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {pendingMembers.map((pm) => (
              <div
                key={pm.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#050507] p-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
                    <span>
                      {pm.shirtNumber != null ? `#${pm.shirtNumber} ` : ""}
                      {getPrimaryPlayerName(pm.displayName, pm.nickname)}
                    </span>
                    <span className="rounded-sm bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-300">
                      {isSmallSided ? pm.preferredGroup : pm.preferredSlot}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-zinc-400">
                    Claimed by{" "}
                    <strong className="text-zinc-200">
                      {pm.claimedByName ?? pm.displayName}
                    </strong>
                    {pm.claimedByEmail ? ` (${pm.claimedByEmail})` : ""}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={pendingClaimId === pm.id}
                    onClick={() => handleClaimDecision(pm.id, "approve")}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-3.5 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:cursor-wait disabled:bg-white/15 disabled:text-zinc-500"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {pendingClaimId === pm.id ? "Working…" : "Approve"}
                  </button>
                  <button
                    type="button"
                    disabled={pendingClaimId === pm.id}
                    onClick={() => handleClaimDecision(pm.id, "reject")}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-wait disabled:opacity-60"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Invite / Claim Link Modal */}
      {showInviteModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowInviteModal(false)}
        >
          <div
            className="relative flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-[#050507] p-1 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowInviteModal(false)}
              aria-label="Close invite modal"
              className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.12] bg-[#111114] text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex-1 overflow-y-auto">
              <InviteShareCard
                teamId={teamId}
                teamSlug={teamSlug}
                teamName={teamName}
                inviteToken={inviteToken}
                unclaimedCount={unclaimedCount}
                canManage={canManage}
              />
            </div>
          </div>
        </div>
      )}

      {/* Manager Add Squad Player / Guest Ringer / From Club Modal */}
      {canManage && showAddModal && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="relative flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111114] shadow-2xl sm:rounded-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close add player modal"
                className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.12] bg-[#050507] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex flex-col justify-between gap-3 pr-8 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-lg font-bold uppercase tracking-tight text-white">
                    Add Player to Squad
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Pre-add players to claim via WhatsApp, add an unregistered
                    guest ringer{showClubPoolTab ? ", or pull from another club team" : ""}.
                  </p>
                </div>

                <div className="inline-flex shrink-0 rounded-md border border-white/[0.08] bg-[#050507] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setAddTab("SQUAD");
                      setAddFeedback(null);
                    }}
                    className={`rounded-sm px-2.5 py-1.5 font-semibold transition ${
                      addTab === "SQUAD"
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    + Squad
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddTab("GUEST");
                      setAddFeedback(null);
                    }}
                    className={`rounded-sm px-2.5 py-1.5 font-semibold transition ${
                      addTab === "GUEST"
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    + Guest / Ringer
                  </button>
                  {showClubPoolTab && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddTab("CLUB");
                        setAddFeedback(null);
                      }}
                      className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1.5 font-semibold transition ${
                        addTab === "CLUB"
                          ? "bg-white text-black"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      <Building2 className="h-3 w-3" />
                      From Club
                    </button>
                  )}
                </div>
              </div>
            </div>

          {addTab === "CLUB" && showClubPoolTab ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
                {addFeedback?.error && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                    {addFeedback.error}
                  </div>
                )}
                {addFeedback?.success && (
                  <div className="rounded-lg border border-white/[0.14] bg-white/[0.05] px-3.5 py-2.5 text-xs text-zinc-200">
                    {addFeedback.success}
                  </div>
                )}

                {clubCandidates.length > 6 && (
                  <input
                    type="text"
                    value={clubSearch}
                    onChange={(e) => setClubSearch(e.target.value)}
                    placeholder="Filter club players by name or team..."
                    className="w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                  />
                )}

                {availableClubCandidates.length === 0 ? (
                  <div className="rounded-lg border border-white/[0.08] bg-[#050507] px-4 py-8 text-center text-xs text-zinc-400">
                    {clubSearch.trim()
                      ? "No matching club players found."
                      : "All active players from sibling club teams are already on this squad."}
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.08] rounded-lg border border-white/[0.08] bg-[#050507]">
                    {availableClubCandidates.map((c) => {
                      const isPulling = pullingMemberId === c.sourceMemberId;
                      return (
                        <div
                          key={c.sourceMemberId}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-white">
                              <span className="truncate">
                                {c.shirtNumber != null ? `#${c.shirtNumber} ` : ""}
                                {getPrimaryPlayerName(c.displayName, c.nickname)}
                              </span>
                              {c.isClaimed && (
                                <BadgeCheck
                                  className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                                  aria-label="Claimed account"
                                />
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                              <span className="font-semibold uppercase text-zinc-300">
                                {isSmallSided ? c.preferredGroup : c.preferredSlot}
                              </span>
                              <span>·</span>
                              <span className="truncate">{c.sourceTeamName}</span>
                              <span className="rounded-sm border border-white/[0.1] bg-[#111114] px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-300">
                                {c.sourceTeamFormatBadge}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isPulling}
                            onClick={() => handlePullClubMember(c)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-3 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:bg-white/15 disabled:text-zinc-500"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {isPulling ? "Adding…" : "Add"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center justify-end border-t border-white/[0.08] bg-[#111114] px-5 py-3.5 sm:px-6">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/[0.24] hover:text-white"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
          <form
            onSubmit={handleAddSubmit}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
              {addFeedback?.error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  {addFeedback.error}
                </div>
              )}
              {addFeedback?.success && (
                <div className="rounded-lg border border-white/[0.14] bg-white/[0.05] px-3.5 py-2.5 text-xs text-zinc-200">
                  {addFeedback.success}
                </div>
              )}
              <input type="hidden" name="teamId" value={teamId} />
              <input type="hidden" name="teamSlug" value={teamSlug} />
              <input type="hidden" name="memberType" value={addMode} />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {addMode === "GUEST" ? "Guest / Ringer Name" : "Player Name"}
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  name="displayName"
                  required
                  value={addDisplayName}
                  onChange={(e) => setAddDisplayName(e.target.value)}
                  placeholder={
                    addMode === "GUEST"
                      ? "e.g. Connor (Callum's mate)"
                      : "e.g. Jamie Vardy"
                  }
                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Nickname (optional)
                </label>
                <input
                  type="text"
                  name="nickname"
                  maxLength={40}
                  placeholder="e.g. Vards"
                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Shirt #
                </label>
                <input
                  type="number"
                  name="shirtNumber"
                  min={1}
                  max={99}
                  placeholder="e.g. 19"
                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Preferred Slot
                </label>
                <select
                  name="preferredSlot"
                  defaultValue={isSmallSided ? "MID" : "CM"}
                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm text-white focus:border-white/35 focus:outline-none"
                >
                  {isSmallSided ? (
                    <>
                      <option value="GK">GK</option>
                      <option value="DEF">DEF</option>
                      <option value="MID">MID</option>
                      <option value="FWD">FWD</option>
                    </>
                  ) : (
                    SLOT_OPTIONS.map((grp) => (
                      <optgroup key={grp.group} label={grp.group}>
                        {grp.slots.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot} ({grp.group})
                          </option>
                        ))}
                      </optgroup>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Match Fee Rule
                </label>
                <select
                  name="feeExemptionType"
                  key={addMode}
                  defaultValue={addMode === "GUEST" ? "GUEST_RATE" : "STANDARD"}
                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm text-white focus:border-white/35 focus:outline-none"
                >
                  {Object.entries(EXEMPTION_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {addMode === "SQUAD" && (
              <div className="grid gap-3 rounded-lg border border-white/[0.08] bg-[#050507] p-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {subTiers.length > 0 && !isSmallSided && (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Season Signing-On Tier
                      </label>
                      <Link
                        href={`/teams/${teamSlug}/finances?tab=season-subs`}
                        className="text-[11px] font-semibold text-zinc-300 hover:text-white hover:underline"
                      >
                        Edit tiers →
                      </Link>
                    </div>
                    <select
                      name="seasonSubTierId"
                      defaultValue={
                        (
                          subTiers.find((t) => !t.exemptWeeklyMatchFee) ??
                          subTiers[0]
                        )?.id ?? ""
                      }
                      className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#111114] px-3 py-1.5 text-xs text-white"
                    >
                      <option value="">No signing-on tier</option>
                      {subTiers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({formatPence(t.amountPence)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex flex-col justify-center gap-1.5 pt-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Delegate Squad Duties
                  </span>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-200">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        name="isTreasurer"
                        className="rounded border-white/20 bg-[#111114] accent-white"
                      />
                      Treasurer
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        name="isFineMaster"
                        className="rounded border-white/20 bg-[#111114] accent-white"
                      />
                      Fine Master
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        name="isCoManager"
                        className="rounded border-white/20 bg-[#111114] accent-white"
                      />
                      Co-Manager
                    </label>
                  </div>
                </div>

                {subTiers.length > 0 && !isSmallSided && (
                  <div className="flex items-center pt-2">
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        name="postSeasonSubNow"
                        className="rounded border-white/20 bg-[#111114] accent-white"
                      />
                      Post signing-on sub charge to ledger now
                    </label>
                  </div>
                )}

                {subTiers.length > 0 && isSmallSided && (
                  <details className="sm:col-span-2 lg:col-span-3 rounded-lg border border-white/[0.08] bg-[#111114] px-3 py-2">
                    <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200">
                      Optional: Season Signing-On Tier
                    </summary>
                    <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            Season Signing-On Tier
                          </label>
                          <Link
                            href={`/teams/${teamSlug}/finances?tab=season-subs`}
                            className="text-[11px] font-semibold text-zinc-300 hover:text-white hover:underline"
                          >
                            Edit tiers →
                          </Link>
                        </div>
                        <select
                          name="seasonSubTierId"
                          defaultValue=""
                          className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs text-white"
                        >
                          <option value="">No signing-on tier</option>
                          {subTiers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({formatPence(t.amountPence)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center pt-2">
                        <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                          <input
                            type="checkbox"
                            name="postSeasonSubNow"
                            className="rounded border-white/20 bg-[#050507] accent-white"
                          />
                          Post signing-on sub charge to ledger now
                        </label>
                      </div>
                    </div>
                  </details>
                )}
              </div>
            )}

            </div>

            <div className="flex shrink-0 items-center justify-end gap-3 border-t border-white/[0.08] bg-[#111114] px-5 py-3.5 sm:px-6">
              {isAdding && (
                <span className="text-xs font-medium text-zinc-400">
                  Saving{pendingAddCount > 1 ? ` (${pendingAddCount})` : ""}…
                </span>
              )}
              <button
                type="submit"
                disabled={isAdding || !addDisplayName.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-zinc-500"
              >
                <UserPlus className="h-4 w-4" />
                {addMode === "GUEST"
                  ? "Add Unregistered Guest / Ringer"
                  : "Add Player to Squad Roster"}
              </button>
            </div>
          </form>
          )}
          </div>
        </div>
      )}

      {/* Filter Popover, Optional Tools Popover & View Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
        <div ref={filterPopoverRef} className="relative">
          {(() => {
            const activeFilterLabel =
              filterTab === "ALL"
                ? null
                : filterTab === "UNCLAIMED"
                ? "Unclaimed"
                : filterTab === "GUEST"
                ? "Guests"
                : filterTab === "PENDING"
                ? "Pending"
                : filterTab;
            const unclaimedTabCount = optimisticMembers.filter(
              (m) => m.memberType === "SQUAD" && m.userId === null
            ).length;
            const guestTabCount = optimisticMembers.filter(
              (m) => m.memberType === "GUEST"
            ).length;

            return (
              <>
                <button
                  type="button"
                  onClick={() => setFilterOpen((o) => !o)}
                  aria-expanded={filterOpen}
                  aria-haspopup="true"
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-bold tracking-tight transition ${
                    activeFilterLabel
                      ? "border-white/[0.24] bg-[#111114] text-white"
                      : "border-white/[0.08] bg-[#111114] text-zinc-300 hover:border-white/[0.2] hover:text-white"
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  <span>Filter</span>
                  {activeFilterLabel && (
                    <span className="rounded-sm bg-white px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-black">
                      {activeFilterLabel}
                    </span>
                  )}
                </button>

                {filterOpen && (
                  <div className="absolute left-0 top-full z-[60] mt-2 w-64 rounded-lg border border-white/[0.1] bg-[#111114] p-3 shadow-2xl">
                    <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Filter Squad
                      </span>
                      {filterTab !== "ALL" && (
                        <button
                          type="button"
                          onClick={() => {
                            setFilterTab("ALL");
                            setFilterOpen(false);
                          }}
                          className="text-[11px] font-semibold text-zinc-400 transition hover:text-white"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <div className="mt-2.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Position
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {(
                          [
                            ["ALL", `All (${optimisticMembers.length})`],
                            ["GK", "GK"],
                            ["DEF", "DEF"],
                            ["MID", "MID"],
                            ["FWD", "FWD"],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setFilterTab(key);
                              setFilterOpen(false);
                            }}
                            className={`rounded-md px-2.5 py-1 text-xs font-bold tracking-tight transition ${
                              filterTab === key
                                ? "bg-white text-black"
                                : "border border-white/[0.08] bg-[#050507] text-zinc-300 hover:border-white/[0.2] hover:text-white"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 border-t border-white/[0.08] pt-2.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Status
                      </div>
                      <div className="mt-1.5 flex flex-col gap-1">
                        {pendingMembers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setFilterTab("PENDING");
                              setFilterOpen(false);
                            }}
                            className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs font-bold tracking-tight transition ${
                              filterTab === "PENDING"
                                ? "bg-white text-black"
                                : "border border-white/[0.08] bg-[#050507] text-zinc-300 hover:border-white/[0.2] hover:text-white"
                            }`}
                          >
                            <span>Pending Approvals</span>
                            <span className="num text-[11px] opacity-75">
                              {pendingMembers.length}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setFilterTab("UNCLAIMED");
                            setFilterOpen(false);
                          }}
                          className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs font-bold tracking-tight transition ${
                            filterTab === "UNCLAIMED"
                              ? "bg-white text-black"
                              : "border border-white/[0.08] bg-[#050507] text-zinc-300 hover:border-white/[0.2] hover:text-white"
                          }`}
                        >
                          <span>Unclaimed</span>
                          <span className="num text-[11px] opacity-75">
                            {unclaimedTabCount}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFilterTab("GUEST");
                            setFilterOpen(false);
                          }}
                          className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs font-bold tracking-tight transition ${
                            filterTab === "GUEST"
                              ? "bg-white text-black"
                              : "border border-white/[0.08] bg-[#050507] text-zinc-300 hover:border-white/[0.2] hover:text-white"
                          }`}
                        >
                          <span>Guests / Ringers</span>
                          <span className="num text-[11px] opacity-75">
                            {guestTabCount}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {canManage && (
          <div ref={toolsPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setToolsOpen((o) => !o)}
              aria-expanded={toolsOpen}
              aria-haspopup="true"
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-bold tracking-tight transition ${
                gkRotationEnabled || kitBagEnabled
                  ? "border-white/[0.24] bg-[#111114] text-white"
                  : "border-white/[0.08] bg-[#111114] text-zinc-300 hover:border-white/[0.2] hover:text-white"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Tools</span>
              {(gkRotationEnabled || kitBagEnabled) && (
                <span className="num rounded-sm bg-white px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-black">
                  {(gkRotationEnabled ? 1 : 0) + (kitBagEnabled ? 1 : 0)}
                </span>
              )}
            </button>

            {toolsOpen && (
              <div className="absolute left-0 top-full z-[60] mt-2 w-72 rounded-lg border border-white/[0.1] bg-[#111114] p-3 shadow-2xl">
                <div className="border-b border-white/[0.08] pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Optional Squad Tools
                  </span>
                </div>
                <div className="mt-2.5 space-y-2">
                  <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-white/[0.08] bg-[#050507] p-2.5 transition hover:border-white/[0.18]">
                    <div>
                      <div className="text-xs font-bold text-white">
                        GK Rotation
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        Track goalie turns &amp; who&apos;s up next in goal
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={gkRotationEnabled}
                      onChange={(e) =>
                        handleToggleTool("gkRotation", e.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#111114] accent-white"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-white/[0.08] bg-[#050507] p-2.5 transition hover:border-white/[0.18]">
                    <div>
                      <div className="text-xs font-bold text-white">
                        Kit-Bag Tracker
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        Track who has the matchday kit bag
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={kitBagEnabled}
                      onChange={(e) =>
                        handleToggleTool("kitBag", e.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#111114] accent-white"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}
        </div>

        <div
          className="inline-flex shrink-0 items-center rounded-md border border-white/[0.08] bg-[#111114] p-0.5 text-xs"
          role="group"
          aria-label="Squad view mode"
        >
          <button
            type="button"
            onClick={() => setViewMode("compact")}
            aria-pressed={viewMode === "compact"}
            className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 font-semibold transition ${
              viewMode === "compact"
                ? "bg-white text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <Rows3 className="h-3.5 w-3.5" />
            Compact
          </button>
          <button
            type="button"
            onClick={() => setViewMode("detailed")}
            aria-pressed={viewMode === "detailed"}
            className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 font-semibold transition ${
              viewMode === "detailed"
                ? "bg-white text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <LayoutList className="h-3.5 w-3.5" />
            Detailed
          </button>
        </div>
      </div>

      {/* Optional GK Rotation Strip */}
      {gkRotationEnabled && (
        <div className="rounded-lg border border-white/[0.08] bg-[#111114] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                GK ROTATION
              </span>
              <span className="text-zinc-600">·</span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                UP NEXT:
              </span>
              <span className="truncate font-bold text-white">
                {gkUpNext
                  ? getPrimaryPlayerName(gkUpNext.displayName, gkUpNext.nickname)
                  : "No eligible players"}
              </span>
              {gkUpNext && (
                <span className="num text-[11px] text-zinc-500">
                  ({gkUpNext.gkTurnsCount}{" "}
                  {gkUpNext.gkTurnsCount === 1 ? "turn" : "turns"})
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {canManage && gkUpNext && (
                <button
                  type="button"
                  disabled={gkUpdatingId === gkUpNext.id}
                  onClick={() => handleLogGkTurn(gkUpNext.id, 1)}
                  className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-black transition hover:bg-zinc-200 disabled:bg-white/15 disabled:text-zinc-500"
                >
                  Log Turn
                </button>
              )}
              <button
                type="button"
                onClick={() => setGkRotaOpen((o) => !o)}
                aria-expanded={gkRotaOpen}
                className="inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-white/[0.24] hover:text-white"
              >
                Rota
                <ChevronDown
                  className={`h-3 w-3 transition-transform ${
                    gkRotaOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          </div>

          {gkRotaOpen && (
            <div className="mt-2.5 divide-y divide-white/[0.06] border-t border-white/[0.08] pt-2">
              {[...gkEligibleSorted, ...gkExcludedMembers].map((m, idx) => {
                const isUpNext = !m.gkRotationExcluded && idx === 0;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-2 py-1.5 text-xs ${
                      m.gkRotationExcluded ? "opacity-50" : ""
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-semibold text-white">
                        {getPrimaryPlayerName(m.displayName, m.nickname)}
                      </span>
                      {isUpNext && (
                        <span className="rounded-sm bg-white px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-black">
                          Up Next
                        </span>
                      )}
                      {m.gkRotationExcluded && (
                        <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                          Excluded
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="num text-[11px] font-bold text-zinc-300">
                        {m.gkTurnsCount}
                      </span>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            disabled={
                              gkUpdatingId === m.id || m.gkTurnsCount === 0
                            }
                            onClick={() => handleLogGkTurn(m.id, -1)}
                            aria-label={`Decrement GK turns for ${m.displayName}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/[0.1] bg-[#050507] text-zinc-300 transition hover:border-white/[0.24] hover:text-white disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={gkUpdatingId === m.id}
                            onClick={() => handleLogGkTurn(m.id, 1)}
                            aria-label={`Increment GK turns for ${m.displayName}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/[0.1] bg-[#050507] text-zinc-300 transition hover:border-white/[0.24] hover:text-white disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={gkUpdatingId === m.id}
                            onClick={() =>
                              handleToggleGkExcluded(m.id, !m.gkRotationExcluded)
                            }
                            className="rounded border border-white/[0.1] bg-[#050507] px-2 py-0.5 text-[10px] font-semibold text-zinc-400 transition hover:border-white/[0.24] hover:text-white"
                          >
                            {m.gkRotationExcluded ? "Include" : "Exclude"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Optional Kit-Bag Tracker Strip */}
      {kitBagEnabled && (
        <div className="rounded-lg border border-white/[0.08] bg-[#111114] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <Shirt className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                KIT BAG
              </span>
              <span className="text-zinc-600">·</span>
              <span className="truncate font-bold text-white">
                {kitBagHolder
                  ? getPrimaryPlayerName(
                      kitBagHolder.displayName,
                      kitBagHolder.nickname
                    )
                  : "Unassigned"}
              </span>
              {kitBagHolder && kitBagDateLabel && (
                <span className="text-[11px] text-zinc-500">
                  since {kitBagDateLabel}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {kitBagHolder && (
                <button
                  type="button"
                  onClick={async () => {
                    const holderName = getPrimaryPlayerName(
                      kitBagHolder.displayName,
                      kitBagHolder.nickname
                    );
                    try {
                      await navigator.clipboard.writeText(
                        `👕 Kit bag is with ${holderName} for next match!`
                      );
                      setCopiedKitBagWa(true);
                      setTimeout(() => setCopiedKitBagWa(false), 2000);
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-white/[0.24] hover:text-white"
                >
                  {copiedKitBagWa ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy WhatsApp
                    </>
                  )}
                </button>
              )}

              {canManage && (
                <div ref={kitPickerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setKitPickerOpen((o) => !o)}
                    aria-expanded={kitPickerOpen}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-black transition hover:bg-zinc-200"
                  >
                    Pass Kit Bag
                  </button>

                  {kitPickerOpen && (
                    <div className="absolute right-0 top-full z-[60] mt-2 max-h-64 w-56 overflow-y-auto rounded-lg border border-white/[0.1] bg-[#111114] p-1.5 shadow-2xl">
                      <button
                        type="button"
                        onClick={() => handleAssignKitBag(null)}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                          localKitHolderId === null
                            ? "bg-white font-bold text-black"
                            : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        <span>Unassigned</span>
                        {localKitHolderId === null && (
                          <Check className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {optimisticMembers.map((m) => {
                        const isHolder = localKitHolderId === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleAssignKitBag(m.id)}
                            className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                              isHolder
                                ? "bg-white font-bold text-black"
                                : "text-zinc-200 hover:bg-white/[0.06] hover:text-white"
                            }`}
                          >
                            <span className="truncate">
                              {getPrimaryPlayerName(m.displayName, m.nickname)}
                            </span>
                            {isHolder && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Squad Roster List */}
      <div className="border-t border-white/[0.08]">
        {filteredMembers.map((member) => {
          const bal = formatPlayerBalance(member.balancePence);
          const isEditing = editingId === member.id;
          const isMe = member.userId === currentUserId;
          const isCompact = viewMode === "compact";
          const isExpanded = !isCompact || expandedId === member.id || isEditing;
          const isClaimed =
            member.memberType === "SQUAD" &&
            member.userId !== null &&
            member.claimStatus !== "PENDING";
          const isPending =
            member.userId !== null && member.claimStatus === "PENDING";
          const isUnclaimed =
            member.memberType === "SQUAD" && member.userId === null;
          const positionLabel =
            isSmallSided || member.preferredGroup === member.preferredSlot
              ? member.preferredSlot === "Unassigned"
                ? "Unassigned"
                : member.preferredGroup
              : `${member.preferredGroup} • ${member.preferredSlot}`;

          const statItems: Array<{ label: string; value: number }> = [];
          if (statConfig.appearances) {
            statItems.push({ label: "Apps", value: member.stats?.apps ?? 0 });
          }
          if (statConfig.goals) {
            statItems.push({ label: "Goals", value: member.stats?.goals ?? 0 });
          }
          if (statConfig.assists) {
            statItems.push({
              label: "Assists",
              value: member.stats?.assists ?? 0,
            });
          }
          if (statConfig.motm) {
            statItems.push({ label: "MOTM", value: member.stats?.motm ?? 0 });
          }

          return (
            <div
              key={member.id}
              className={`border-b border-white/[0.08] transition-colors ${
                isCompact
                  ? "px-1 py-2.5 hover:bg-white/[0.02]"
                  : "px-1 py-4 hover:bg-white/[0.02]"
              } ${isUnclaimed ? "opacity-80" : ""}`}
            >
              {isCompact ? (
                <>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedId(expandedId === member.id ? null : member.id)
                    }
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <JerseyIcon
                        number={member.shirtNumber ?? ""}
                        primaryHex={primaryKitHex}
                        secondaryHex={secondaryKitHex}
                        kitPattern={kitPattern}
                        size="sm"
                      />
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span
                          className={`truncate text-sm font-bold ${
                            isUnclaimed ? "text-zinc-300" : "text-white"
                          }`}
                        >
                          {getPrimaryPlayerName(
                            member.displayName,
                            member.nickname
                          )}
                        </span>
                        {hasDistinctNickname(
                          member.displayName,
                          member.nickname
                        ) && (
                          <span
                            className={`truncate text-xs font-medium ${
                              isUnclaimed ? "text-zinc-500" : "text-zinc-400"
                            }`}
                          >
                            ({member.displayName})
                          </span>
                        )}
                        {isClaimed && (
                          <BadgeCheck
                            className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                            aria-label="Claimed"
                          />
                        )}
                        <span className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          {positionLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        title={bal.label}
                        className={`text-xs font-extrabold whitespace-nowrap num ${
                          bal.state === "CREDIT"
                            ? "text-emerald-400"
                            : bal.state === "OWES"
                            ? "text-rose-400"
                            : "text-zinc-400"
                        }`}
                      >
                        {bal.formatted}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${
                          isExpanded ? "rotate-180 text-zinc-300" : ""
                        }`}
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="mt-2 space-y-2.5 border-t border-white/[0.06] pt-2.5">
                      {statItems.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 rounded-md border border-white/[0.08] bg-[#050507] px-3 py-2">
                          {statItems.map((st) => (
                            <div
                              key={st.label}
                              className="flex items-baseline gap-1.5 pr-2 last:pr-0"
                            >
                              <span className="num text-sm font-extrabold text-white">
                                {st.value}
                              </span>
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                                {st.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          {isMe && (
                            <span className="font-bold text-white">You</span>
                          )}
                          {member.memberType === "GUEST" && (
                            <span className="inline-flex items-center gap-1 text-zinc-300">
                              <Sparkles className="h-3 w-3" />
                              Guest / Ringer
                            </span>
                          )}
                          {isPending && (
                            <span className="inline-flex items-center gap-1 text-[#EF4444]">
                              <Clock className="h-3 w-3" />
                              Pending Approval
                            </span>
                          )}
                          {member.role === "MANAGER" && (
                            <span className="inline-flex items-center gap-1 text-zinc-200">
                              <ShieldCheck className="h-3 w-3" />
                              Manager
                            </span>
                          )}
                          {(member.isTreasurer ||
                            member.role === "TREASURER") && (
                            <span className="inline-flex items-center gap-1 text-zinc-200">
                              <Coins className="h-3 w-3" />
                              Treasurer
                            </span>
                          )}
                          {(member.isFineMaster ||
                            member.role === "FINE_MASTER") && (
                            <span className="inline-flex items-center gap-1 text-zinc-200">
                              <Gavel className="h-3 w-3" />
                              Fine Master
                            </span>
                          )}
                          <span>{EXEMPTION_LABELS[member.feeExemptionType]}</span>
                          {member.seasonSubTierName && (
                            <span>
                              Sub: {member.seasonSubTierName} (
                              {formatPence(
                                member.seasonSubTierAmountPence ?? 0
                              )}
                              )
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canManage && isPending && (
                            <>
                              <button
                                type="button"
                                disabled={pendingClaimId === member.id}
                                onClick={() =>
                                  handleClaimDecision(member.id, "approve")
                                }
                                className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:cursor-wait disabled:bg-white/15 disabled:text-zinc-500"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {pendingClaimId === member.id
                                  ? "Working…"
                                  : "Approve"}
                              </button>
                              <button
                                type="button"
                                disabled={pendingClaimId === member.id}
                                onClick={() =>
                                  handleClaimDecision(member.id, "reject")
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-wait disabled:opacity-60"
                              >
                                <X className="h-3.5 w-3.5" />
                                Reject
                              </button>
                            </>
                          )}
                          {(canManage || canEditFinances || isMe) && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingId(isEditing ? null : member.id)
                              }
                              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.24]"
                            >
                              {isEditing ? (
                                <>
                                  <X className="h-3.5 w-3.5" />
                                  Close
                                </>
                              ) : (
                                <>
                                  <Pencil className="h-3.5 w-3.5" />
                                  {!canManage && !canEditFinances
                                    ? "Edit Nickname"
                                    : "Edit"}
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="flex items-start gap-3.5">
                    <JerseyIcon
                      number={member.shirtNumber ?? ""}
                      primaryHex={primaryKitHex}
                      secondaryHex={secondaryKitHex}
                      kitPattern={kitPattern}
                      size="md"
                    />

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-base font-bold ${
                            isUnclaimed ? "text-zinc-300" : "text-white"
                          }`}
                        >
                          {getPrimaryPlayerName(
                            member.displayName,
                            member.nickname
                          )}
                        </span>
                        {hasDistinctNickname(
                          member.displayName,
                          member.nickname
                        ) && (
                          <span className="text-xs font-medium text-zinc-400">
                            ({member.displayName})
                          </span>
                        )}
                        {isClaimed && (
                          <BadgeCheck
                            className="h-4 w-4 shrink-0 text-emerald-400"
                            aria-label="Claimed"
                          />
                        )}
                        {isMe && (
                          <span className="text-[11px] font-bold uppercase tracking-wider text-white">
                            You
                          </span>
                        )}
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          {positionLabel}
                        </span>

                        {member.memberType === "GUEST" && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                            <Sparkles className="h-3 w-3" />
                            Guest / Ringer
                          </span>
                        )}
                        {isPending && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[#EF4444]">
                            <Clock className="h-3 w-3" />
                            Pending Approval
                          </span>
                        )}
                      </div>

                      {/* Delegated Role & Fee Rule Chips */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                        {member.role === "MANAGER" && (
                          <span className="inline-flex items-center gap-1 text-zinc-200">
                            <ShieldCheck className="h-3 w-3" />
                            Manager
                          </span>
                        )}
                        {(member.isTreasurer ||
                          member.role === "TREASURER") && (
                          <span className="inline-flex items-center gap-1 text-zinc-200">
                            <Coins className="h-3 w-3" />
                            Treasurer
                          </span>
                        )}
                        {(member.isFineMaster ||
                          member.role === "FINE_MASTER") && (
                          <span className="inline-flex items-center gap-1 text-zinc-200">
                            <Gavel className="h-3 w-3" />
                            Fine Master
                          </span>
                        )}

                        <span>{EXEMPTION_LABELS[member.feeExemptionType]}</span>

                        {member.seasonSubTierName && (
                          <span>
                            Sub: {member.seasonSubTierName} (
                            {formatPence(member.seasonSubTierAmountPence ?? 0)})
                          </span>
                        )}
                      </div>

                      {statItems.length > 0 && (
                        <div className="mt-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-white/[0.08] bg-[#050507] px-2.5 py-1">
                          {statItems.map((st) => (
                            <span
                              key={st.label}
                              className="inline-flex items-baseline gap-1"
                            >
                              <span className="num text-xs font-extrabold text-white">
                                {st.value}
                              </span>
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                                {st.label}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Outstanding Balance visible to all squad members + Edit Trigger for Managers/Treasurers */}
                  <div className="flex items-center justify-between gap-4 border-t border-white/[0.06] pt-3 lg:justify-end lg:border-t-0 lg:pt-0">
                    <div className="text-left lg:text-right">
                      <div
                        className={`num text-sm font-extrabold ${
                          bal.state === "CREDIT"
                            ? "text-emerald-400"
                            : bal.state === "OWES"
                            ? "text-rose-400"
                            : "text-zinc-200"
                        }`}
                      >
                        {bal.formatted}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {bal.label}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canManage && isPending && (
                        <>
                          <button
                            type="button"
                            disabled={pendingClaimId === member.id}
                            onClick={() =>
                              handleClaimDecision(member.id, "approve")
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:cursor-wait disabled:bg-white/15 disabled:text-zinc-500"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {pendingClaimId === member.id
                              ? "Working…"
                              : "Approve"}
                          </button>
                          <button
                            type="button"
                            disabled={pendingClaimId === member.id}
                            onClick={() =>
                              handleClaimDecision(member.id, "reject")
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-wait disabled:opacity-60"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </>
                      )}

                      {(canManage || canEditFinances || isMe) && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingId(isEditing ? null : member.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.24]"
                        >
                          {isEditing ? (
                            <>
                              <X className="h-3.5 w-3.5" />
                              Close
                            </>
                          ) : (
                            <>
                              <Pencil className="h-3.5 w-3.5" />
                              {!canManage && !canEditFinances
                                ? "Edit Nickname"
                                : "Edit"}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Inline Edit Drawer */}
              {isEditing && (
                <div className="mt-4 border-t border-white/[0.08] pt-4">
                  <form
                    action={async (fd) => {
                      await updateSquadMemberAction(fd);
                      setEditingId(null);
                    }}
                    className="space-y-4"
                  >
                    <input type="hidden" name="teamId" value={teamId} />
                    <input type="hidden" name="teamSlug" value={teamSlug} />
                    <input type="hidden" name="memberId" value={member.id} />

                    {!canManage && !canEditFinances && isMe ? (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <div className="flex-1 max-w-sm">
                          <label className="block text-[11px] font-medium text-zinc-400">
                            Your Nickname (optional — shown on team sheets,
                            RSVPs &amp; squad list)
                          </label>
                          <input
                            type="text"
                            name="nickname"
                            maxLength={40}
                            defaultValue={member.nickname ?? ""}
                            placeholder="e.g. Bazza, Macca (leave blank for full name)"
                            className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          className="rounded-lg bg-white px-4 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200"
                        >
                          Save Nickname
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                          {canManage && (
                            <>
                              <div>
                                <label className="block text-[11px] font-medium text-zinc-400">
                                  Display Name
                                </label>
                                <input
                                  type="text"
                                  name="displayName"
                                  defaultValue={member.displayName}
                                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white focus:border-white/35 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-medium text-zinc-400">
                                  Nickname
                                </label>
                                <input
                                  type="text"
                                  name="nickname"
                                  maxLength={40}
                                  defaultValue={member.nickname ?? ""}
                                  placeholder="Optional"
                                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-medium text-zinc-400">
                                  Shirt #
                                </label>
                                <input
                                  type="number"
                                  name="shirtNumber"
                                  defaultValue={member.shirtNumber ?? ""}
                                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white focus:border-white/35 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-medium text-zinc-400">
                                  Preferred Slot
                                </label>
                                <select
                                  name="preferredSlot"
                                  defaultValue={
                                    isSmallSided
                                      ? member.preferredGroup
                                      : member.preferredSlot
                                  }
                                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white focus:border-white/35 focus:outline-none"
                                >
                                  {isSmallSided ? (
                                    <>
                                      <option value="GK">GK</option>
                                      <option value="DEF">DEF</option>
                                      <option value="MID">MID</option>
                                      <option value="FWD">FWD</option>
                                    </>
                                  ) : (
                                    SLOT_OPTIONS.map((grp) => (
                                      <optgroup key={grp.group} label={grp.group}>
                                        {grp.slots.map((slot) => (
                                          <option key={slot} value={slot}>
                                            {slot} ({grp.group})
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))
                                  )}
                                </select>
                              </div>
                            </>
                          )}

                          {!canManage && isMe && (
                            <div>
                              <label className="block text-[11px] font-medium text-zinc-400">
                                Your Nickname
                              </label>
                              <input
                                type="text"
                                name="nickname"
                                maxLength={40}
                                defaultValue={member.nickname ?? ""}
                                placeholder="Optional"
                                className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                              />
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-400">
                              Match Fee Rule
                            </label>
                            <select
                              name="feeExemptionType"
                              defaultValue={member.feeExemptionType}
                              className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white focus:border-white/35 focus:outline-none"
                            >
                              {Object.entries(EXEMPTION_LABELS).map(
                                ([v, l]) => (
                                  <option key={v} value={v}>
                                    {l}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-400">
                              Season Sub Tier
                            </label>
                            <select
                              name="seasonSubTierId"
                              defaultValue={member.seasonSubTierId ?? ""}
                              className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white focus:border-white/35 focus:outline-none"
                            >
                              <option value="">None</option>
                              {subTiers.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name} ({formatPence(t.amountPence)})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {canManage && (
                          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#050507] p-3">
                            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-200">
                              <div className="flex items-center gap-2">
                                <span className="text-zinc-400">
                                  Squad Type:
                                </span>
                                <select
                                  name="memberType"
                                  defaultValue={member.memberType}
                                  className="rounded-lg border border-white/[0.12] bg-[#111114] px-2 py-1 text-xs text-white"
                                >
                                  <option value="SQUAD">
                                    Full Squad Roster
                                  </option>
                                  <option value="GUEST">
                                    Guest / Ringer (Unregistered)
                                  </option>
                                </select>
                              </div>

                              <label className="inline-flex items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  name="isCoManager"
                                  defaultChecked={member.role === "MANAGER"}
                                  className="rounded border-white/20 bg-[#111114] accent-white"
                                />
                                Manager
                              </label>
                              <label className="inline-flex items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  name="isTreasurer"
                                  defaultChecked={
                                    member.isTreasurer ||
                                    member.role === "TREASURER"
                                  }
                                  className="rounded border-white/20 bg-[#111114] accent-white"
                                />
                                Treasurer
                              </label>
                              <label className="inline-flex items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  name="isFineMaster"
                                  defaultChecked={
                                    member.isFineMaster ||
                                    member.role === "FINE_MASTER"
                                  }
                                  className="rounded border-white/20 bg-[#111114] accent-white"
                                />
                                Fine Master
                              </label>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="submit"
                                className="rounded-lg bg-white px-4 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200"
                              >
                                Save Changes
                              </button>
                            </div>
                          </div>
                        )}

                        {!canManage && (
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              className="rounded-lg bg-white px-4 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200"
                            >
                              {isMe ? "Save Changes" : "Save Financial Rules"}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </form>

                  {canManage && !isMe && (
                    <div className="mt-3 flex flex-col justify-between gap-3 border-t border-white/[0.08] pt-3 sm:flex-row sm:items-start">
                      {member.userId ? (
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.08] bg-[#050507] px-3 py-2">
                            <span className="text-[11px] text-zinc-300">
                              <strong className="text-white">
                                Forgot password?
                              </strong>{" "}
                              Generate a 24h WhatsApp password reset link:
                            </span>
                            <button
                              type="button"
                              disabled={isGeneratingReset}
                              onClick={() => handleGenerateResetLink(member.id)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-[11px] font-bold text-black transition hover:bg-zinc-200 disabled:bg-white/15 disabled:text-zinc-500"
                            >
                              {copiedResetId === member.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  Copied Reset Link!
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copy Password Reset Link
                                </>
                              )}
                            </button>
                            {resetLinkByMember[member.id] && (
                              <input
                                type="text"
                                readOnly
                                value={resetLinkByMember[member.id]}
                                onFocus={(e) => e.currentTarget.select()}
                                className="w-full rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1 font-mono text-[10px] text-zinc-300 sm:w-auto sm:min-w-[240px]"
                              />
                            )}
                          </div>

                          <form
                            action={async (fd) => {
                              await resetSquadMemberLoginAction(fd);
                              setEditingId(null);
                            }}
                            className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2"
                          >
                            <input type="hidden" name="teamId" value={teamId} />
                            <input
                              type="hidden"
                              name="teamSlug"
                              value={teamSlug}
                            />
                            <input
                              type="hidden"
                              name="memberId"
                              value={member.id}
                            />
                            <div className="text-[11px] text-amber-100">
                              <span className="font-bold text-amber-300">
                                Wrong account linked?
                              </span>{" "}
                              Unlink login &amp; rotate claim token (keeps all
                              stats, roles &amp; fee history).
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-200">
                              <input
                                type="checkbox"
                                name="rotateTeamInvite"
                                className="rounded border-amber-500/50 bg-[#050507] accent-amber-400"
                              />
                              Rotate team /join link
                            </label>
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/30"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              Unlink Login
                            </button>
                          </form>
                        </div>
                      ) : (
                        (() => {
                          const claimedTargets = optimisticMembers.filter(
                            (m) => m.userId !== null && m.id !== member.id
                          );
                          if (claimedTargets.length === 0) return <div />;
                          const selectedTargetId =
                            mergeTargetBySource[member.id] ?? "";
                          const isConfirming =
                            confirmMergeSourceId === member.id;
                          const targetObj = claimedTargets.find(
                            (c) => c.id === selectedTargetId
                          );
                          return (
                            <details className="w-full max-w-lg rounded-lg border border-white/[0.08] bg-[#050507] px-3 py-2">
                              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-white">
                                <GitMerge className="h-3.5 w-3.5" />
                                Merge Duplicate Profile
                              </summary>
                              <div className="mt-2.5 space-y-2.5 border-t border-white/[0.08] pt-2.5">
                                <p className="text-[11px] text-zinc-400">
                                  Move all stats, RSVPs, MOTM votes, and fee
                                  ledger history from{" "}
                                  <strong className="text-white">
                                    {member.displayName}
                                  </strong>{" "}
                                  into an existing claimed player, then remove
                                  this duplicate.
                                </p>
                                {mergeError && (
                                  <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                                    {mergeError}
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    value={selectedTargetId}
                                    onChange={(e) => {
                                      setMergeTargetBySource((prev) => ({
                                        ...prev,
                                        [member.id]: e.target.value,
                                      }));
                                      setConfirmMergeSourceId(null);
                                      setMergeError(null);
                                    }}
                                    className="min-w-[180px] flex-1 rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs text-white focus:border-white/35 focus:outline-none"
                                  >
                                    <option value="">
                                      Select claimed player…
                                    </option>
                                    {claimedTargets.map((ct) => (
                                      <option key={ct.id} value={ct.id}>
                                        {ct.shirtNumber != null
                                          ? `#${ct.shirtNumber} `
                                          : ""}
                                        {getPrimaryPlayerName(
                                          ct.displayName,
                                          ct.nickname
                                        )}
                                        {ct.claimedByEmail
                                          ? ` (${ct.claimedByEmail})`
                                          : ""}
                                      </option>
                                    ))}
                                  </select>

                                  {!isConfirming ? (
                                    <button
                                      type="button"
                                      disabled={!selectedTargetId || isMerging}
                                      onClick={() =>
                                        setConfirmMergeSourceId(member.id)
                                      }
                                      className="rounded-md bg-white px-3 py-1.5 text-[11px] font-bold text-black transition hover:bg-zinc-200 disabled:bg-white/15 disabled:text-zinc-500"
                                    >
                                      Merge…
                                    </button>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isMerging}
                                        onClick={() =>
                                          handleMergeMembers(member.id)
                                        }
                                        className="rounded-md bg-white px-3 py-1.5 text-[11px] font-bold text-black transition hover:bg-zinc-200 disabled:bg-white/15 disabled:text-zinc-500"
                                      >
                                        {isMerging
                                          ? "Merging…"
                                          : `Confirm Merge into ${
                                              targetObj?.displayName ?? "Player"
                                            }`}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isMerging}
                                        onClick={() =>
                                          setConfirmMergeSourceId(null)
                                        }
                                        className="rounded-md border border-white/[0.12] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400 hover:text-white"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </details>
                          );
                        })()
                      )}

                      <form
                        action={removeSquadMemberAction}
                        className="flex shrink-0 justify-end"
                      >
                        <input type="hidden" name="teamId" value={teamId} />
                        <input
                          type="hidden"
                          name="teamSlug"
                          value={teamSlug}
                        />
                        <input
                          type="hidden"
                          name="memberId"
                          value={member.id}
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove from roster
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
