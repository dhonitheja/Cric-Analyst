/* What people see while playing with friends is paused. */
import { ChaiStall, Friend, Tipsy } from './Art.jsx';

export const TIMEOUT = 'Strategic timeout!', SAFER = 'We\u2019re making the dressing room safer.';
/** Both sides at the tea stall, waiting. */
export const TeaBreak = ({ className = '' }) => (
  <svg className={className} viewBox="0 0 560 230" aria-hidden="true">
    <path d="M0 226H560" stroke="currentColor" strokeWidth="3" opacity=".35" />
    <ChaiStall x={20} y={226} />
    <Friend x={290} y={226} pose="field" shirt="#eab747" shorts="#14213d" cap="#c53524" /><Friend x={375} y={226} pose="cheer" shirt="#c53524" shorts="#fcf6e7" skin="#6f4327" flip />
    <Tipsy x={470} y={226} />
  </svg>
);
