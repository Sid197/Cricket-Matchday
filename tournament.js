const groups = ['A','B','C','D'];

function createTournament(name, entries, limit, wickets) {
  const fixtures = [];
  const pools = entries.map((teams,group) => ({label:groups[group],teams}));
  for (const pool of pools) {
    for (let a = 0; a < pool.teams.length; a++) {
      for (let b = a + 1; b < pool.teams.length; b++) {
        fixtures.push({id:'G' + pool.label + '-' + a + '-' + b, group:pool.label, teams:[pool.teams[a],pool.teams[b]]});
      }
    }
  }
  return {name, pools, fixtures, bracket:[], limit, wickets};
}
function fixtureMatch(fixture) {
  return state.matches.find(match => match.fixtureId === fixture.id);
}
function matchFinished(match) {
  return match?.innings.length === 2 && ended(match);
}
function winner(match) {
  if (!matchFinished(match)) return null;
  const first = match.innings[0];
  const second = current(match);
  if (first.runs === second.runs) return match.decider ?? null;
  return match.teams[first.runs > second.runs ? first.side : second.side];
}
function standings(tournament, pool) {
  const rows = new Map(pool.teams.map(name => [name,{name,played:0,wins:0,losses:0,tied:0,points:0,runs:0,balls:0,againstRuns:0,againstBalls:0,nrr:0}]));
  for (const fixture of tournament.fixtures.filter(f => f.group === pool.label)) {
    const match = fixtureMatch(fixture);
    if (!matchFinished(match)) continue;
    const won = winner(match);
    for (const i of match.innings) {
      const row = rows.get(match.teams[i.side]);
      const other = rows.get(match.teams[1-i.side]);
      const squad = match.squads?.[i.side];
      const maxWickets = squad?.length ? Math.min(match.wickets,squad.length-1) : match.wickets;
      const balls = i.wickets >= maxWickets ? match.limit * 6 : i.balls;
      row.played++;
      row.runs += i.runs;
      row.balls += balls;
      other.againstRuns += i.runs;
      other.againstBalls += balls;
      if (won === row.name) {row.wins++;row.points += 2;}
      else if (won) row.losses++;
      else {row.tied++;row.points++;}
    }
  }
  for (const row of rows.values()) {
    row.nrr = (row.balls ? row.runs * 6 / row.balls : 0) - (row.againstBalls ? row.againstRuns * 6 / row.againstBalls : 0);
  }
  return [...rows.values()].sort((a,b) => b.points-a.points || b.nrr-a.nrr || b.wins-a.wins || a.name.localeCompare(b.name));
}
function standingsMarkup(tournament) {
  return tournament.pools.map(pool => '<h3>Group ' + pool.label + '</h3><table aria-label="Group ' + pool.label + ' standings"><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>T</th><th>Pts</th><th>NRR</th></tr></thead><tbody>' +
    standings(tournament,pool).map(r => '<tr><td>' + esc(r.name) + '</td><td>' + [r.played,r.wins,r.losses,r.tied,r.points,r.nrr.toFixed(3)].join('</td><td>') + '</td></tr>').join('') + '</tbody></table>').join('');
}
function fixtureTeams(fixture, tournament) {
  return fixture.teams ?? fixture.from.map(id => winner(fixtureMatch(tournament.bracket.find(f => f.id === id))));
}
function fixtureMarkup(fixture, tournament) {
  const teams = fixtureTeams(fixture,tournament);
  const match = fixtureMatch(fixture);
  const final = matchFinished(match);
  let text = teams.every(Boolean) ? 'Scheduled' : 'Awaiting winners';
  if (match) text = final && !fixture.group && !winner(match) ? 'Tie · winner needed' : result(match) || 'In progress';
  return '<li><button data-fixture="' + fixture.id + '"' + (!teams.every(Boolean) && !match ? ' disabled' : '') + '>' +
    esc(teams.map((name,n) => name ?? 'Winner ' + fixture.from[n]).join(' vs ')) +
    '<span class="muted"> · ' + esc(text) + '</span></button></li>';
}
function seedBracket(tournament, qualifiers) {
  const [a,b,c,d] = qualifiers;
  tournament.bracket = [
    {id:'QF1',teams:[a[0],b[1]]},{id:'QF2',teams:[c[0],d[1]]},
    {id:'QF3',teams:[b[0],a[1]]},{id:'QF4',teams:[d[0],c[1]]},
    {id:'SF1',from:['QF1','QF2']},{id:'SF2',from:['QF3','QF4']},
    {id:'Final',from:['SF1','SF2']}
  ];
}
function tournamentSetup() {
  if (state.teams.length < 15 || state.teams.length > 20) {
    form('Set up tournament','<p>Add 15–20 teams under Teams. You currently have ' + state.teams.length + '.</p>','Open teams',() => {
      dialog.close();
      queueMicrotask(manageTeams);
    });
    return;
  }
  const names = state.teams.map((name,index) => '<label><span>' + esc(name) + '</span><select name="group' + index + '">' +
    groups.map((group,n) => '<option value="' + n + '"' + (index%4 === n ? ' selected' : '') + '>Group ' + group + '</option>').join('') + '</select></label>').join('');
  form('Set up tournament',field('Tournament name','name','Cricket Tournament','required maxlength="80"') +
    '<div class="fields">' + field('Overs per innings','limit',20,'type="number" min="1" max="50" required') +
    field('Wickets per innings','wickets',10,'type="number" min="1" max="10" required') +
    '</div><p class="muted">Assign each team to a group.</p><div class="fields">' + names + '</div>', 'Create fixtures', values => {
      const entries = groups.map(() => []);
      const name = values.name.trim();
      if (!name) return 'Enter a tournament name.';
      state.teams.forEach((team,index) => entries[Number(values['group' + index])].push(team));
      const sizes = entries.map(pool => pool.length);
      if (Math.max(...sizes)-Math.min(...sizes) > 1) return 'Balance the groups so their sizes differ by at most one team.';
      state.tournament = createTournament(name,entries,Number(values.limit),Number(values.wickets));
      save();
      queueMicrotask(showTournament);
    });
}
function showTournament() {
  const tournament = state.tournament;
  if (!tournament) { tournamentSetup(); return; }
  const complete = tournament.fixtures.filter(f => matchFinished(fixtureMatch(f))).length;
  const final = tournament.bracket.at(-1);
  const champion = final ? winner(fixtureMatch(final)) : null;
  dialog.innerHTML = '<h2 id="dialog-title">' + esc(tournament.name) + '</h2>' +
    (champion ? '<p class="accent">Champion · ' + esc(champion) + '</p>' : '') +
    '<p class="muted">' + complete + ' of ' + tournament.fixtures.length + ' group matches completed</p>' +
    '<div class="actions"><button id="fixture-tab" aria-controls="tournament-view">Fixtures</button><button id="table-tab" aria-controls="tournament-view">Standings</button><button id="bracket-tab" aria-controls="tournament-view">Knockouts</button></div>' +
    '<div id="tournament-view"></div><div class="form-actions"><button data-close>Close</button></div>';
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  const show = view => {
    for (const key of ['fixture','table','bracket']) el(key + '-tab').setAttribute('aria-pressed',String(key === view));
    const body = el('tournament-view');
    if (view === 'fixture') {
      body.innerHTML = tournament.pools.map(pool => '<details><summary>Group ' + pool.label + '</summary><ul class="history">' +
        tournament.fixtures.filter(f => f.group === pool.label).map(f => fixtureMarkup(f,tournament)).join('') + '</ul></details>').join('');
    }
    if (view === 'table') {
      body.innerHTML = '<p class="muted">Win 2 points · Tie 1 point · Loss 0 points. Tiebreakers are net run rate, wins, then team name.</p>' + standingsMarkup(tournament);
    }
    if (view === 'bracket') {
      body.innerHTML = tournament.bracket.length ? '<ul class="history">' + tournament.bracket.map(f => '<li><h3>' + f.id + '</h3><ul class="history">' + fixtureMarkup(f,tournament) + '</ul></li>').join('') + '</ul>' :
        complete === tournament.fixtures.length ? '<p>Confirm the qualifiers to create the quarter-finals.</p><button class="primary" id="seed">Review qualifiers</button>' :
        '<p>Finish all group fixtures to unlock the quarter-finals.</p>';
      if (el('seed')) el('seed').onclick = () => confirmQualifiers(tournament);
    }
    for (const button of body.querySelectorAll('[data-fixture]')) button.onclick = () => {
      const fixture = [...tournament.fixtures,...tournament.bracket].find(f => f.id === button.dataset.fixture);
      const match = fixtureMatch(fixture);
      if (!match) {newMatch(fixture);return;}
      state.active = match.id;
      save();
      dialog.close();
    };
  };
  el('fixture-tab').onclick = () => show('fixture');
  el('table-tab').onclick = () => show('table');
  el('bracket-tab').onclick = () => show('bracket');
  show(tournament.bracket.length ? 'bracket' : 'fixture');
  if (!dialog.open) dialog.showModal();
}
function confirmQualifiers(tournament) {
  const selects = tournament.pools.map(pool => {
    const ranked = standings(tournament,pool);
    return '<h3>Group ' + pool.label + '</h3><div class="fields">' + [0,1].map(slot =>
      '<label>' + (slot ? 'Runner-up' : 'Winner') + '<select name="' + pool.label + slot + '">' +
      ranked.map((row,n) => '<option value="' + esc(row.name) + '"' + (n===slot ? ' selected' : '') + '>' + esc(row.name) + '</option>').join('') +
      '</select></label>').join('') + '</div>';
  }).join('');
  form('Confirm qualifiers','<p>Confirming locks group results. Adjust the qualifiers here if your tournament uses a different tiebreaker.</p>' + selects,'Create quarter-finals',values => {
    const ranked = groups.map(group => [values[group+'0'],values[group+'1']]);
    if (ranked.some(pair => pair[0] === pair[1])) return 'Select two different qualifiers in every group.';
    seedBracket(tournament,ranked);
    save();
    queueMicrotask(showTournament);
  });
}
function resultLocked(match) {
  const tournament = state.tournament;
  if (!match.fixtureId || !tournament) return false;
  if (tournament.bracket.length && tournament.fixtures.some(f => f.id === match.fixtureId)) return true;
  return tournament.bracket.some(f => f.from?.includes(match.fixtureId) && fixtureMatch(f));
}
function pickDecider(match) {
  const options = match.teams.map((team,n) => '<option value="' + n + '">' + esc(team) + '</option>').join('');
  form('Record knockout winner','<p>The scores are tied. Select the winner after your tournament tiebreaker.</p><label>Winner<select name="winner" required><option value="">Select team</option>' + options + '</select></label>', 'Save winner',values => {
    match.decider = match.teams[Number(values.winner)];
    save();
  });
}

