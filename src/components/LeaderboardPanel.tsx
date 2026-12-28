import { RotateCcw } from 'lucide-react';
import {
  type GameRecord,
  TARGETS,
  type TargetId,
  buildOverallLeaderboard,
  buildTargetLeaderboard,
  countUniquePlayers,
  formatAbsError,
  formatSeconds,
  formatSignedDelta,
  normalizeName,
} from '../game/rules';

export type LeaderboardTab = 'overall' | TargetId;

interface LeaderboardPanelProps {
  records: readonly GameRecord[];
  activeTab: LeaderboardTab;
  onTabChange: (tab: LeaderboardTab) => void;
  currentPlayerName: string;
  onResetClick: () => void;
  isRunning?: boolean;
}

const TABS: readonly { id: LeaderboardTab; label: string }[] = [
  { id: 'overall', label: '종합' },
  { id: '5', label: '5초' },
  { id: '7.77', label: '7.77초' },
  { id: '10', label: '10초' },
];

export function LeaderboardPanel({
  records,
  activeTab,
  onTabChange,
  currentPlayerName,
  onResetClick,
  isRunning = false,
}: LeaderboardPanelProps) {
  const normalizedCurrent = normalizeName(currentPlayerName);
  const totalPlayers = countUniquePlayers(records);
  const targetEntries =
    activeTab === 'overall' ? [] : buildTargetLeaderboard(records, activeTab);
  const overallEntries =
    activeTab === 'overall' ? buildOverallLeaderboard(records) : [];
  const resetDisabled = records.length === 0 || isRunning;

  return (
    <aside
      className="flex h-full flex-col rounded-xl bg-[#14171A] border border-[#272D32] p-5 sm:p-6"
      aria-label="실시간 순위표"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2
            className="text-lg font-bold tracking-tight text-[#F4F6F5]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            순위표
          </h2>
          <div className="mt-0.5 text-xs text-[#9AA3A0] tabular-nums whitespace-nowrap">
            <span>참가자 {totalPlayers}명</span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span>총 {records.length}건</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onResetClick}
          disabled={resetDisabled}
          className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            resetDisabled
              ? 'border-[#22282D] bg-[#0F1214] text-[#5B6461] cursor-not-allowed'
              : 'border-[#2F373D] bg-[#0E1113] text-[#C8D0CD] hover:border-[#FF6B6B]/55 hover:text-[#FF7878]'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          랭킹 초기화
        </button>
      </div>

      {/* Interactive segmented filter tabs */}
      <div
        role="tablist"
        aria-label="목표 시간별 순위 보기"
        className="mt-4 grid grid-cols-4 gap-1 rounded-lg bg-[#0E1113] p-1 border border-[#22282D]"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`min-h-[36px] rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#00CD3C] text-[#07110A]'
                  : 'text-[#9AA3A0] hover:text-[#F4F6F5]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Ranking Body */}
      <div className="mt-4 flex-1 overflow-x-auto">
        {records.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center border-t border-[#22282D] py-10 text-center">
            <p className="text-sm font-medium text-[#F4F6F5]">
              아직 등록된 기록이 없습니다
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9AA3A0]">
              이름을 입력하고 첫 번째 도전자 기록을 남겨보세요.
            </p>
          </div>
        ) : activeTab === 'overall' ? (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#272D32] text-xs font-medium text-[#9AA3A0]">
                <th className="py-2.5 pl-2.5 pr-2 w-11">순위</th>
                <th className="py-2.5 pr-2">이름</th>
                <th className="py-2.5 px-2 text-right">완료</th>
                <th className="py-2.5 pl-2 pr-2.5 text-right">평균 오차</th>
              </tr>
            </thead>
            <tbody>
              {overallEntries.map((entry) => {
                const isMe =
                  normalizedCurrent !== '' &&
                  entry.normalizedName === normalizedCurrent;
                return (
                  <tr
                    key={entry.normalizedName}
                    className={`border-b border-[#22282D] last:border-b-0 ${
                      isMe ? 'bg-[#00CD3C]/[0.09]' : ''
                    }`}
                  >
                    <td
                      className={`py-3 pl-2.5 pr-2 font-mono text-xs font-bold tabular-nums ${
                        entry.rank === 1
                          ? 'text-[#E5BC5B]'
                          : 'text-[#9AA3A0]'
                      }`}
                    >
                      {entry.rank}
                    </td>
                    <td className="py-3 pr-2 max-w-[140px]">
                      <div className="truncate font-semibold text-[#F4F6F5]">
                        {entry.playerName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9AA3A0] tabular-nums">
                        {TARGETS.map((t) => {
                          const rec = entry.recordsByTarget[t.id];
                          return rec
                            ? `${t.shortLabel} ${formatSeconds(rec.elapsedMs)}`
                            : `${t.shortLabel} -`;
                        }).join(' · ')}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right text-xs text-[#9AA3A0] tabular-nums whitespace-nowrap">
                      {entry.completedCount}/3
                    </td>
                    <td className="py-3 pl-2 pr-2.5 text-right font-mono text-xs font-semibold text-[#F4F6F5] tabular-nums whitespace-nowrap">
                      {formatAbsError(entry.avgAbsErrorMs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : targetEntries.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center border-t border-[#22282D] py-10 text-center">
            <p className="text-sm font-medium text-[#F4F6F5]">
              이 구간의 기록이 아직 없습니다
            </p>
            <p className="mt-1.5 text-xs text-[#9AA3A0]">
              가장 먼저 도전해서 1위 자리를 차지해보세요.
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#272D32] text-xs font-medium text-[#9AA3A0]">
                <th className="py-2.5 pl-2.5 pr-2 w-11">순위</th>
                <th className="py-2.5 pr-2">이름</th>
                <th className="py-2.5 px-2 text-right">기록</th>
                <th className="py-2.5 pl-2 pr-2.5 text-right">오차</th>
              </tr>
            </thead>
            <tbody>
              {targetEntries.map((entry) => {
                const isMe =
                  normalizedCurrent !== '' &&
                  entry.normalizedName === normalizedCurrent;
                const isExact = entry.absErrorMs <= 30;
                return (
                  <tr
                    key={entry.id}
                    className={`border-b border-[#22282D] last:border-b-0 ${
                      isMe ? 'bg-[#00CD3C]/[0.09]' : ''
                    }`}
                  >
                    <td
                      className={`py-3 pl-2.5 pr-2 font-mono text-xs font-bold tabular-nums ${
                        entry.rank === 1
                          ? 'text-[#E5BC5B]'
                          : 'text-[#9AA3A0]'
                      }`}
                    >
                      {entry.rank}
                    </td>
                    <td className="py-3 pr-2 max-w-[130px]">
                      <div className="truncate font-semibold text-[#F4F6F5]">
                        {entry.playerName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9AA3A0]">
                        {entry.isBlind ? '블라인드' : '공개'}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-xs font-semibold text-[#F4F6F5] tabular-nums whitespace-nowrap">
                      {formatSeconds(entry.elapsedMs)}초
                    </td>
                    <td
                      className={`py-3 pl-2 pr-2.5 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        isExact ? 'text-[#00CD3C]' : 'text-[#9AA3A0]'
                      }`}
                    >
                      {formatSignedDelta(entry.errorMs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </aside>
  );
}
