'use strict';
const KEY = 'cricket-matchday-v1';
const el = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const overs = balls => Math.floor(balls / 6) + '.' + balls % 6;
const rate = (runs, balls) => balls ? (runs * 6 / balls).toFixed(2) : '—';
const newBatter = name => ({name, runs:0, balls:0, fours:0, sixes:0});
const newBowler = name => ({name, runs:0, balls:0, wickets:0});
function innings(side, striker, partner, bowler) {
  return {side, runs:0, wickets:0, balls:0, extras:0, strike:0, pair:[newBatter(striker),newBatter(partner)], retired:[], bowlers:[newBowler(bowler)], bowler:0, deliveries:[], closed:false};
}
function current(match) { return match.innings.at(-1); }
function wicketLimit(match) {
  const squad = match.squads?.[current(match).side];
  return squad?.length ? Math.min(match.wickets,squad.length-1) : match.wickets;
}
function target(match) { return match.innings[0].runs + 1; }
function ended(match) {
  const i = current(match);
  return i.closed || i.balls >= match.limit * 6 || i.wickets >= wicketLimit(match) || (match.innings.length === 2 && i.runs >= target(match));
}
function delivery(match, kind, runs, wicket = {}) {
  if (ended(match)) return;
  const i = current(match);
  const batter = i.pair[i.strike];
  const bowler = i.bowlers[i.bowler];
  const illegal = kind === 'wd' || kind === 'nb';
  const offBat = kind === 'bat' || kind === 'w' || kind === 'nb' && !wicket.noBallExtras;
  const batRuns = offBat ? runs : 0;
  const extras = kind === 'wd' ? 1 + runs : kind === 'nb' ? 1 + (wicket.noBallExtras ? runs : 0) : kind === 'bye' || kind === 'lb' ? runs : 0;
  const total = batRuns + extras;
  const over = Math.floor(i.balls / 6);
  i.runs += total;
  i.extras += extras;
  if (kind !== 'bye' && kind !== 'lb') bowler.runs += total;
  if (!illegal) {
    batter.balls++;
    bowler.balls++;
    i.balls++;
  }
  if (offBat) {
    batter.runs += batRuns;
    if (kind !== 'w' && batRuns === 4) batter.fours++;
    if (kind !== 'w' && batRuns === 6) batter.sixes++;
  }
  if (kind === 'w') {
    i.wickets++;
    if (wicket.credit) bowler.wickets++;
    const slot = wicket.end === 'partner' ? 1 - i.strike : i.strike;
    i.retired.push(i.pair[slot]);
    i.pair[slot] = newBatter(wicket.name || '—');
  }
  if (runs % 2 || kind === 'w' && wicket.swap) i.strike = 1 - i.strike;
  if (!illegal && i.balls % 6 === 0) i.strike = 1 - i.strike;
  const label = kind === 'bat' ? String(runs) : kind === 'w' ? (runs ? runs + '+W' : 'W') : kind === 'wd' ? total + 'Wd' : kind === 'nb' ? 'Nb' + (runs ? '+' + runs : '') : runs + (kind === 'bye' ? 'B' : 'Lb');
  i.deliveries.push({over, legal:!illegal, label, style:illegal || kind === 'bye' || kind === 'lb' ? 'extra' : kind === 'w' ? 'wicket' : runs === 4 || runs === 6 ? 'boundary' : ''});
}
function result(match) {
  const i = current(match);
  if (match.innings.length === 1) return ended(match) ? 'Innings break · Target ' + target(match) : '';
  if (i.runs >= target(match)) {
    const left = wicketLimit(match) - i.wickets;
    return match.teams[i.side] + ' won by ' + left + (left === 1 ? ' wicket' : ' wickets');
  }
  if (ended(match)) {
    const margin = target(match) - 1 - i.runs;
    return margin ? match.teams[1-i.side] + ' won by ' + margin + (margin === 1 ? ' run' : ' runs') : match.decider ? match.decider + ' won the tiebreaker' : 'Match tied';
  }
  const need = target(match) - i.runs;
  const left = match.limit * 6 - i.balls;
  return 'Need ' + need + (need === 1 ? ' run' : ' runs') + ' from ' + left + (left === 1 ? ' ball' : ' balls');
}
function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {teams:[],matches:[],active:null}; }
  catch { return {teams:[],matches:[],active:null}; }
}
let state = read();
const teamKey = name => name.trim().toLowerCase();
const savedTeam = name => state.rosters?.find(team => teamKey(team.name) === teamKey(name));
const roster = name => savedTeam(name)?.members ?? [];
let isScreen = new URLSearchParams(location.search).has('screen');
const active = () => state.matches.find(match => match.id === state.active);
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch {
    el('notice').textContent = 'Browser storage is unavailable or full. Keep this page open to retain your score.';
    el('notice').hidden = false;
  }
  render();
}
function change(action) {
  const match = active();
  if (!match) return;
  match.undo.push(JSON.stringify(match.innings));
  if (match.undo.length > 20) match.undo.shift();
  action(match);
  save();
}
function undo() {
  const match = active();
  if (!match?.undo.length || resultLocked(match)) return;
  delete match.decider;
  match.innings = JSON.parse(match.undo.pop());
  save();
}
function render() {
  document.body.classList.toggle('screen', isScreen);
  el('exit').hidden = !isScreen;
  const match = active();
  el('controls').hidden = !match || isScreen;
  if (!match) {
    el('board').innerHTML = '<section class="board empty-state"><div class="eyebrow">Tournament scoreboard</div><h1>Cricket Matchday</h1><p>' + (isScreen ? 'Waiting for a match.' : 'Add your tournament teams, then start scoring a match ball by ball.') + '</p>' + (isScreen ? '' : '<div class="actions" style="justify-content:flex-start"><button class="primary" id="start">New match</button><button id="add-teams">Add teams</button></div>') + '</section>';
    if (!isScreen) {
      el('start').onclick = newMatch;
      el('add-teams').onclick = manageTeams;
    }
    return;
  }
  const i = current(match);
  const chase = match.innings.length === 2;
  const done = ended(match);
  const message = result(match);
  const bowler = i.bowlers[i.bowler];
  const previousOver = i.balls > 0 && i.balls % 6 === 0 && i.deliveries.at(-1)?.legal;
  const over = Math.max(0, Math.floor(i.balls / 6) - Number(previousOver));
  const balls = i.deliveries.filter(ball => ball.over === over);
  const slots = balls.map(ball => '<span class="ball ' + ball.style + '">' + ball.label + '</span>');
  while (slots.length < balls.length + 6 - balls.filter(ball => ball.legal).length) slots.push('<span class="ball empty" aria-label="Remaining delivery">·</span>');
  const metric = (label,value) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>';
  const batters = [i.strike,1-i.strike].map(slot => {
    const p = i.pair[slot];
    return '<tr><td>' + esc(p.name) + (slot === i.strike && !done ? ' <span class="accent" aria-label="on strike">*</span>' : '') + '</td><td>' + p.runs + '</td><td>' + p.balls + '</td><td>' + p.fours + '</td><td>' + p.sixes + '</td><td>' + (p.balls ? (p.runs * 100 / p.balls).toFixed(1) : '—') + '</td></tr>';
  }).join('');
  el('board').innerHTML = '<section class="board"><div class="match"><h1>' + esc(match.teams[0]) + ' <span class="muted">vs</span> ' + esc(match.teams[1]) + '</h1><span class="badge">' + (done ? chase ? 'Final' : 'Innings break' : 'Innings ' + match.innings.length) + '</span></div>' +
    '<div class="hero"><div><div class="batting">' + esc(match.teams[i.side]) + '</div><div class="score">' + i.runs + '<span>/</span>' + i.wickets + '</div>' + (chase ? '<div class="eyebrow">' + esc(match.teams[1-i.side]) + ' ' + match.innings[0].runs + '/' + match.innings[0].wickets + ' · ' + overs(match.innings[0].balls) + ' overs</div>' : '') + '</div><dl class="metrics">' +
    metric('Overs', overs(i.balls) + ' / ' + match.limit) + metric('Run rate', rate(i.runs,i.balls)) + metric('Extras', i.extras) + (chase ? metric('Target', target(match)) + metric('Required rate', done ? '—' : rate(target(match)-i.runs,match.limit*6-i.balls)) : '') + '</dl></div>' +
    (message ? '<p class="message" role="status">' + esc(message) + '</p>' : '') +
    '<div class="details"><section><h2>Batting</h2><table aria-label="Batting statistics"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>' + batters + '</tbody></table></section>' +
    '<section><h2>Bowling</h2><table aria-label="Bowling statistics"><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody><tr><td>' + esc(bowler.name) + '</td><td>' + overs(bowler.balls) + '</td><td>' + bowler.runs + '</td><td>' + bowler.wickets + '</td><td>' + rate(bowler.runs,bowler.balls) + '</td></tr></tbody></table></section></div>' +
    '<section class="over"><div class="section-head"><h2>Over ' + (over+1) + '</h2><p class="overmeta">' + (previousOver ? 'Over complete' : 'Ball by ball') + '</p></div><div class="balls">' + slots.join('') + '</div></section></section>';
  el('undo').disabled = !match.undo.length || resultLocked(match);
  for (const button of document.querySelectorAll('#runs button,#extras button')) button.disabled = done;
  el('swap').disabled = done;
  el('players').disabled = done;
  const needsWinner = done && chase && match.fixtureId && !match.fixtureId.startsWith('G') && !winner(match);
  el('advance').hidden = chase && done && !needsWinner;
  if (needsWinner) {el('advance').textContent = 'Record tiebreak winner';return;}
  el('advance').textContent = chase ? 'End match' : done ? 'Start chase' : 'End innings';
}
const dialog = el('modal');
const field = (label, name, value = '', attrs = '') => '<label>' + label + '<input name="' + name + '" value="' + esc(value) + '" ' + attrs + '></label>';
function playerField(label, name, members, value = '', placeholder = 'Select player') {
  if (!members.length) return field(label,name,value,'maxlength="40" placeholder="' + esc(placeholder) + '"');
  return '<label>' + label + '<select name="' + name + '" required><option value="">' + esc(placeholder) + '</option>' +
    members.map(member => '<option value="' + esc(member) + '"' + (member === value ? ' selected' : '') + '>' + esc(member) + '</option>').join('') + '</select></label>';
}
function names(batting, bowling) {
  return '<div class="fields">' + playerField('Opening striker','striker',batting) +
    playerField('Opening partner','partner',batting) + '</div>' + playerField('Opening bowler','bowler',bowling);
}
function form(title, content, label, submit) {
  dialog.innerHTML = '<form><h2 id="dialog-title">' + title + '</h2>' + content + '<p class="notice" data-error role="alert" hidden></p><div class="form-actions"><button type="button" data-close>Cancel</button><button class="primary">' + label + '</button></div></form>';
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const error = submit(values);
    if (error) {
      const notice = dialog.querySelector('[data-error]');
      notice.textContent = error;
      notice.hidden = false;
    } else dialog.close();
  };
  if (!dialog.open) dialog.showModal();
}
function manageTeams() {
  dialog.innerHTML = '<h2 id="dialog-title">Tournament teams</h2><p class="muted">Add a team and enter player names and optional jersey numbers.</p>' +
    '<ul class="history">' + state.teams.map((name,index) =>
      '<li><button data-team="' + index + '">' + esc(name) + ' <span class="muted">· ' + roster(name).length + ' players</span></button></li>'
    ).join('') + '</ul><div class="form-actions"><button data-close>Close</button><button id="add-team" class="primary">Add team</button></div>';
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  el('add-team').onclick = () => editTeam();
  for (const button of dialog.querySelectorAll('[data-team]')) button.onclick = () => editTeam(Number(button.dataset.team));
  if (!dialog.open) dialog.showModal();
}
function editTeam(index) {
  const previous = state.teams[index];
  const team = previous ? savedTeam(previous) : null;
  form(previous ? 'Edit team' : 'Add team',
    field('Team Name','name',previous,'required maxlength="60"') +
    '<div id="roster-rows"></div><button id="add-player" type="button">Add player</button>',
    'Save team', values => {
      const name = values.name.trim();
      if (!name) return 'Enter a team name.';
      if (state.teams.some((team,n) => n !== index && teamKey(team) === teamKey(name))) return 'A team with this name already exists.';
      const players = [...el('roster-rows').children].map(row => ({
        name: row.querySelector('[data-player]').value.trim(),
        jersey: row.querySelector('[data-jersey]').value.trim()
      })).filter(player => player.name || player.jersey);
      if (players.some(player => !player.name)) return 'Enter a player name for each jersey number.';
      if (players.some(player => player.jersey && !/^\d{1,3}$/.test(player.jersey))) return 'Use up to three digits for each jersey number.';
      const members = players.map(player => player.name);
      if (members.some(member => member.length > 40)) return 'Keep each player name to 40 characters or fewer.';
      if (new Set(members.map(teamKey)).size !== members.length) return 'Use a distinct name for each player on this team.';
      if (members.length < 2) return 'Enter at least two players.';
      state.rosters = (state.rosters ?? []).filter(team => !previous || teamKey(team.name) !== teamKey(previous));
      state.rosters.push({name,members,jerseys:Object.fromEntries(players.filter(player => player.jersey).map(player => [player.name,player.jersey]))});
      if (previous) state.teams[index] = name;
      else state.teams.push(name);
      save();
    });
  const rows = el('roster-rows');
  const appendPlayer = (name = '', jersey = '') => {
    const row = document.createElement('div');
    row.className = 'roster-row';
    row.innerHTML = field('Player Name','player',name,'data-player maxlength="40"') +
      field('Jersey No.','jersey',jersey,'data-jersey inputmode="numeric" maxlength="3" placeholder="Optional"') +
      '<button type="button" aria-label="Remove player row">×</button>';
    row.querySelector('button').onclick = () => {
      row.remove();
      if (!rows.children.length) appendPlayer();
      el('add-player').focus();
    };
    rows.append(row);
    return row.querySelector('[data-player]');
  };
  for (const name of team?.members ?? []) {
    const jerseys = team.jerseys ?? {};
    appendPlayer(name, Object.hasOwn(jerseys,name) ? jerseys[name] : '');
  }
  while (rows.children.length < 2) appendPlayer();
  el('add-player').onclick = () => appendPlayer().focus();
  const back = dialog.querySelector('[data-close]');
  back.textContent = 'Back to teams';
  back.onclick = manageTeams;
}
function teamField(label, name, value) {
  return field(label,name,value,'list="team-options" required maxlength="60"');
}
function newMatch(fixture) {
  const tournament = fixture?.id ? state.tournament : null;
  const fixedTeams = tournament ? fixtureTeams(fixture,tournament) : null;
  const teamFields = fixedTeams ? fixedTeams.map((team,n) => field(n ? 'Team B' : 'Team A',n ? 'b' : 'a',team,'readonly')).join('') :
    teamField('Team A','a',state.teams[0]) + teamField('Team B','b',state.teams[1]);
  const options = '<datalist id="team-options">' + state.teams.map(name => '<option value="' + esc(name) + '"></option>').join('') + '</datalist>';
  form('New match', options + '<div class="fields">' + teamFields +
    field('Overs per innings','limit',tournament?.limit ?? 20,'type="number" min="1" max="50" required') + field('Wickets per innings','wickets',tournament?.wickets ?? 10,'type="number" min="1" max="10" required') +
    '</div><label>Batting first<select name="side"><option value="0">Team A</option><option value="1">Team B</option></select></label>' + '<div id="lineup"></div>', 'Start match', v => {
    const teams = [v.a.trim(),v.b.trim()];
    if (!teams.every(Boolean) || teams[0].toLowerCase() === teams[1].toLowerCase()) return 'Enter two distinct team names.';
    if (v.striker.trim() && teamKey(v.striker) === teamKey(v.partner)) return 'Choose two different opening batters.';
    const squads = teams.map(roster);
    for (const name of teams) if (!state.teams.some(team => team.toLowerCase() === name.toLowerCase())) state.teams.push(name);
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2,8);
    state.matches.unshift({id, fixtureId:tournament ? fixture.id : undefined, teams, squads, limit:Number(v.limit), wickets:Number(v.wickets), innings:[innings(Number(v.side),v.striker.trim() || 'Batter 1',v.partner.trim() || 'Batter 2',v.bowler.trim() || 'Bowler')],undo:[]});
    state.active = id;
    save();
  });
  const setup = dialog.querySelector('form').elements;
  let lastSelection;
  const updateLineup = () => {
    const sides = [setup.a.value,setup.b.value];
    const side = Number(setup.side.value);
    const selection = JSON.stringify([side,...sides.map(teamKey)]);
    if (selection === lastSelection) return;
    lastSelection = selection;
    el('lineup').innerHTML = names(roster(sides[side]),roster(sides[1-side]));
  };
  setup.a.addEventListener('input',updateLineup);
  setup.b.addEventListener('input',updateLineup);
  setup.side.addEventListener('change',updateLineup);
  updateLineup();
}
function showMatches() {
  dialog.innerHTML = '<h2 id="dialog-title">Matches</h2>' + (state.matches.length ? '<ul class="history">' + state.matches.map(m => {
    const i = current(m);
    return '<li><button data-match="' + esc(m.id) + '">' + esc(m.teams.join(' vs ')) + '<br><span class="muted">' + (ended(m) ? esc(result(m)) : 'Innings ' + m.innings.length + ' · ' + esc(m.teams[i.side]) + ' ' + i.runs + '/' + i.wickets + ' · ' + overs(i.balls) + ' overs') + '</span></button></li>';
  }).join('') + '</ul>' : '<p class="muted">Your matches will appear here.</p>') + '<div class="form-actions"><button data-close>Close</button></div>';
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  for (const button of dialog.querySelectorAll('[data-match]')) button.onclick = () => {state.active = button.dataset.match; save(); dialog.close();};
  dialog.showModal();
}
function score(kind, runs, wicket) {
  if (!active() || ended(active())) return;
  change(m => delivery(m,kind,runs,wicket));
}
function extra(kind) {
  const labels = {wd:'Wide',nb:'No ball',bye:'Byes',lb:'Leg byes'};
  const penalty = kind === 'wd' || kind === 'nb';
  const label = kind === 'wd' ? 'Additional wide runs' : kind === 'nb' ? 'Runs off the bat or completed as extras' : 'Runs completed';
  form(labels[kind], (penalty ? '<p class="muted">One penalty run is added automatically. This delivery uses no legal ball.</p>' : '') +
    field(label,'runs',penalty ? 0 : 1,'type="number" min="' + (penalty ? 0 : 1) + '" max="12" required') +
    (kind === 'nb' ? '<label>Credit additional runs to<select name="credit"><option value="bat">Batter</option><option value="extras">No-ball extras</option></select></label>' : ''), 'Record ' + labels[kind].toLowerCase(), v => {
    score(kind,Number(v.runs),{noBallExtras:v.credit === 'extras'});
  });
}
function wicket() {
  const m = active();
  const i = current(m);
  const squad = m.squads?.[i.side] ?? [];
  const used = [...i.pair,...i.retired].map(player => teamKey(player.name));
  const available = squad.filter(name => !used.includes(teamKey(name)));
  const replacement = i.wickets + 1 < wicketLimit(m) && i.balls + 1 < m.limit*6;
  form('Record wicket','<label>Which batter is out?<select name="end"><option value="striker">' + esc(i.pair[i.strike].name) + ' (striker)</option><option value="partner">' + esc(i.pair[1-i.strike].name) + ' (non-striker)</option></select></label>' +
    '<label>Dismissal<select name="type"><option value="bowler">Caught, bowled, LBW, stumped or hit wicket</option><option value="runout">Run out</option><option value="other">Other uncredited dismissal</option></select></label>' +
    field('Completed runs on a run out','runs',0,'type="number" min="0" max="12" required') +
    (replacement ? playerField('Incoming batter','name',available,'','Enter player name') : ''), 'Record wicket', v => {
    if (v.type !== 'runout' && Number(v.runs)) return 'Completed runs here apply to run outs.';
    if (v.type === 'bowler' && v.end === 'partner') return 'Select the striker for a bowler-credited wicket.';
    score('w',Number(v.runs),{end:v.end,credit:v.type==='bowler',name:v.name?.trim()});
  });
}
function players() {
  const match = active();
  const i = current(match);
  const bowler = i.bowlers[i.bowler].name;
  const bowling = match.squads?.[1-i.side] ?? [];
  const batting = match.squads?.[i.side] ?? [];
  const canChangeBatters = !batting.length || !i.deliveries.length;
  form('Players &amp; bowler', (canChangeBatters ?
    playerField('Batter on strike','striker',batting,i.pair[i.strike].name) +
    playerField('Other batter','partner',batting,i.pair[1-i.strike].name) : '') +
    (bowling.length ? playerField('Current bowler','bowler',bowling,bowler) :
    field('Current bowler','bowler',bowler,'list="used-bowlers" required maxlength="40"')) +
    '<datalist id="used-bowlers">' + i.bowlers.map(b => '<option value="' + esc(b.name) + '"></option>').join('') +
    '</datalist><p class="muted">To change bowlers, enter the next bowler’s name. Returning bowlers keep their figures.</p>', 'Save players', v => {
    if (!v.bowler.trim() || canChangeBatters && (!v.striker.trim() || !v.partner.trim())) return 'Enter a name for each player.';
    if (canChangeBatters && teamKey(v.striker) === teamKey(v.partner)) return 'Choose two different batters.';
    change(m => {
      const inn = current(m);
      if (canChangeBatters) {
        inn.pair[inn.strike].name = v.striker.trim();
        inn.pair[1-inn.strike].name = v.partner.trim();
      }
      const name = v.bowler.trim();
      const index = inn.bowlers.findIndex(b => b.name.toLowerCase() === name.toLowerCase());
      if (index < 0 && inn.bowlers[inn.bowler].name === 'Bowler' && inn.deliveries.length === 0) {
        inn.bowlers[inn.bowler].name = name;
      } else {
        if (index < 0) inn.bowlers.push(newBowler(name));
        inn.bowler = index < 0 ? inn.bowlers.length-1 : index;
      }
    });
  });
}
function advance() {
  const m = active();
  const i = current(m);
  if (!ended(m)) {
    const chase = m.innings.length === 2;
    form(chase ? 'End match?' : 'End innings?', '<p>Close ' + esc(m.teams[i.side]) + '’s innings at ' + i.runs + '/' + i.wickets + ' (' + overs(i.balls) + ' overs).</p>', chase ? 'End match' : 'End innings', () => change(match => {current(match).closed = true;}));
    return;
  }
  if (m.innings.length === 2) {
    if (m.fixtureId && !m.fixtureId.startsWith('G') && !winner(m)) pickDecider(m);
    return;
  }
  const side = 1-i.side;
  form('Start second innings', '<p class="muted">' + esc(m.teams[side]) + ' · Target ' + target(m) + '</p>' +
    names(m.squads?.[side] ?? [],m.squads?.[1-side] ?? []),'Start chase', v => {
      if (v.striker.trim() && teamKey(v.striker) === teamKey(v.partner)) return 'Choose two different opening batters.';
      change(match => {
        match.innings.push(innings(side,v.striker.trim() || 'Batter 1',v.partner.trim() || 'Batter 2',v.bowler.trim() || 'Bowler'));
      });
    });
}
function display(on) {
  isScreen = on;
  render();
  if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}
function displayOptions() {
  dialog.innerHTML = '<h2 id="dialog-title">Big screen</h2><p>With phone mirroring, switch to the clean scoreboard between updates, or leave the scorer on screen for continuous scoring.</p><p>For an extended display connected to this device, open a separate scoreboard tab and move it to the display. Both tabs update together in this browser.</p><div class="form-actions"><button data-close>Close</button><button id="open-screen">Open display tab</button><button id="screen-here" class="primary">Display here</button></div>';
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  el('open-screen').onclick = () => {
    const url = new URL(location.href);
    url.searchParams.set('screen','1');
    window.open(url.href,'cricket-matchday-screen');
    dialog.close();
  };
  el('screen-here').onclick = () => {dialog.close();display(true);};
  dialog.showModal();
}