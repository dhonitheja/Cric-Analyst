/* Catches a page that breaks while drawing itself, so people see a way out and not an empty screen. */
import { Component, useState } from 'react';
import { TipsyAlone } from './Art.jsx';
import { download } from './copy.js';

function Recovery({ aside }) {
  const [note, setNote] = useState('');
  const save = () => { try { download(); setNote('Saved to your downloads. It holds your chats, so keep it to yourself. Predictions that are still sealed are left out.'); } catch { setNote('This browser would not make the file.'); } };
  return (
    <main id="main" className="recovery">
      <div className="nothing"><TipsyAlone /><div role="alert"><h1>Bad light stopped play</h1><p>Something on this page broke. Nothing you saved has been deleted.</p></div></div>
      <div className="btns"><button type="button" className="btn red" onClick={() => location.reload()}>Load the page again</button><a className="btn" href="./">Go to the home page</a>
        {aside && <button type="button" className="btn line" onClick={() => { aside(); location.assign(location.pathname); }}>Start without the unfinished match</button>}
        <button type="button" className="btn line" onClick={save}>Download my saved data</button></div>
      <p role="status">{note}</p>
    </main>
  );
}

/** small: one part of a page, replaced by a line of text. aside(): puts an unfinished match out of the way. */
export class Guard extends Component {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  render() {
    if (!this.state.broke) return this.props.children;
    return this.props.small ? <p className="fine">This part is damaged and cannot be shown. It has not been deleted.</p> : <Recovery aside={this.props.aside} />;
  }
}
