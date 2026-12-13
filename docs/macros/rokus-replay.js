// Roku's Replay menu (script macro).
// Acts as the selected token's actor, or Aji Sakusen if nothing is selected.
// Lists one- and two-action class/general/skill feats and actions on the other
// party members that Replay could copy. Clicking one posts it to chat.
// ("Since last round" filtering is intentionally not implemented yet.)

(async () => {
  const user = canvas.tokens.controlled[0]?.actor ?? game.actors.getName('Aji Sakusen');
  if (!user) return ui.notifications.warn("Select Aji's token first.");

  const BLOCKED_TRAITS = new Set([
    'rage',
    'spellcasting',
    'magical',
    'invested',
    'arcane',
    'divine',
    'occult',
    'primal',
    'ancestry',
    'heritage',
    'lineage',
  ]);
  const cost = i => i.system.actions?.value ?? (i.system.actionType?.value === 'reaction' ? 0 : 1);

  const eligible = item => {
    if (!['feat', 'action'].includes(item.type)) return false;
    const at = item.system.actionType?.value;
    if (!['action', 'reaction'].includes(at)) return false;
    if (at === 'action' && ![1, 2].includes(cost(item))) return false;
    const cat = item.system.category;
    if (
      item.type === 'feat' &&
      !['class', 'classfeature', 'general', 'skill', 'bonus'].includes(cat)
    )
      return false;
    if (item.name.startsWith("Roku's")) return false;
    if (item.name.startsWith('[X]')) return false;
    const traits = item.system.traits?.value ?? [];
    return !traits.some(t => BLOCKED_TRAITS.has(t));
  };

  const allies = game.actors.filter(
    a => a.type === 'character' && a.hasPlayerOwner && a.id !== user.id
  );
  let html =
    '<p>Choose an ability to replay (uses your modifiers, ignores its frequency once).</p>';
  const lookup = {};
  for (const ally of allies) {
    const items = ally.items.filter(eligible).sort((a, b) => a.name.localeCompare(b.name));
    if (!items.length) continue;
    html += `<h3>${ally.name}</h3><div style="display:flex;flex-direction:column;gap:2px">`;
    for (const it of items) {
      const key = `${ally.id}.${it.id}`;
      lookup[key] = it;
      const c = it.system.actionType.value === 'reaction' ? 'R' : cost(it);
      html += `<button type="button" data-key="${key}">${it.name} <small>[${c}]</small></button>`;
    }
    html += '</div>';
  }
  if (!Object.keys(lookup).length) html += '<p><em>No eligible abilities found.</em></p>';

  new foundry.applications.api.DialogV2({
    window: { title: "Roku's Replay" },
    position: { width: 380 },
    content: `<div style="max-height:450px;overflow:auto">${html}</div>`,
    buttons: [{ action: 'close', label: 'Close', default: true }],
    render: (event, dialog) => {
      dialog.element.querySelectorAll('button[data-key]').forEach(btn =>
        btn.addEventListener('click', async ev => {
          const it = lookup[btn.dataset.key];
          await it.toMessage(ev, { create: true });
          ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor: user }),
            content: `<p><strong>${user.name}</strong> replays <strong>${it.name}</strong> with Roku's Replay.</p>`,
          });
          dialog.close();
        })
      );
    },
  }).render({ force: true });
})();
