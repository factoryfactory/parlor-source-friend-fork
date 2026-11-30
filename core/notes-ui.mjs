export const wallNotePanel=`
<details id="wall-notes" class="wall-notes">
  <summary>Wall notes <span id="note-count"></span></summary>
  <ul id="note-list"></ul>
  <button class="quiet" id="write-note" type="button">Write a sticky note</button>
</details>`;

export const notePlacement=`
<div id="note-placement" class="note-placement" hidden>
  <button type="button" id="cancel-note-placement" class="quiet" title="Cancel placement and return to your draft">Cancel</button>
  <small id="place-status" role="status"></small>
</div>
<div id="note-aim" class="note-aim" aria-hidden="true" hidden></div>
<span id="note-keys" class="sr-only" hidden>Use the arrow keys to aim at a wall. Hold Shift for finer movement. Press Enter to post, or Escape to return to your draft.</span>
<span id="note-aim-status" class="sr-only" role="status"></span>
<dialog id="note-editor" aria-labelledby="note-title">
  <form id="note-form">
    <div class="note-heading"><h2 id="note-title">Write a sticky note</h2><button type="button" id="close-note" aria-label="Close note">×</button></div>
    <div id="note-paper" class="note-paper" data-color="butter">
      <label for="note-text" class="sr-only">Note text</label>
      <textarea id="note-text" rows="5" maxlength="500" required placeholder="Leave a note…" dir="auto"></textarea>
    </div>
    <fieldset class="note-colors"><legend>Paper color</legend>
      ${['butter','sage','peach','sky'].map(color=>`<label data-color="${color}" title="${color}"><input type="radio" name="note-color" value="${color}"><span class="swatch"><span class="sr-only">${color}</span></span></label>`).join('')}
    </fieldset>
    <p id="note-scope">Anyone who joins this room code can read and edit its wall notes.</p>
    <div id="note-reconcile" hidden><p>Someone changed this note while you were writing.</p><blockquote id="note-latest" dir="auto"></blockquote><button id="use-latest" type="button" class="quiet">Use their version</button></div>
    <p id="note-feedback" role="status"></p>
    <div class="note-editor-actions">
      <button type="button" id="remove-note" hidden>Remove note</button>
      <button type="button" id="move-note" class="quiet" hidden>Move on wall</button>
      <button type="submit" id="save-note" class="primary">Place on wall</button>
    </div>
  </form>
</dialog>`;
