/* A rehearsal. These players do not exist and nothing here happened: the room is marked as a demonstration on every screen. */
const P = (name, role, overseas, seasons, base, bids) => ({ player: { name, role, overseas, seasons }, base, bids });
/** [team, amount] bids in lakh; the last one wins. No bids means unsold. */
export const DEMO = [
  P('Bunty Boundarywala', 'bat', false, 6, 200, [['rcb', 220], ['csk', 400], ['rcb', 700], ['pbks', 950], ['rcb', 1400]]),
  P('Yorker Yadgiri', 'bowl', false, 4, 150, [['srh', 150], ['mi', 300], ['srh', 525]]),
  P('Digby Slogworth', 'bat', true, 3, 200, [['srh', 300], ['kkr', 800], ['srh', 1200], ['kkr', 1500], ['srh', 1825]]),
  P('Gloves Gopalan', 'keep', false, 13, 100, [['csk', 100]]),
  P('Reginald Fulltoss', 'bowl', true, 2, 200, []),
  P('Sweep Shot Shetty', 'bat', false, 8, 100, [['rcb', 120], ['dc', 240], ['rcb', 450]]),
  P('Mystery Mudaliar', 'all', false, 1, 30, [['rr', 40], ['gt', 90], ['lsg', 160], ['rr', 320]]),
  P('Captain Calculator', 'all', false, 14, 200, [['csk', 200], ['gt', 340], ['csk', 500]]),
  P('Helicopter Harinder', 'bat', false, 5, 75, [['pbks', 100], ['rcb', 200], ['pbks', 420]]),
  P('Doosra Dayalan', 'bowl', false, 7, 100, [['kkr', 130], ['mi', 260], ['kkr', 380]]),
  P('Third Man Theo', 'bat', true, 1, 100, []),
  P('Lofty Lakshman', 'bat', false, 3, 50, [['srh', 60], ['rcb', 175], ['srh', 310]]),
];
