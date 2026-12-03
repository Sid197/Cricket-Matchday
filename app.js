for (let n=0; n<=6; n++) {
  const button = document.createElement('button');
  button.textContent = n;
  button.setAttribute('aria-label', n === 0 ? 'Dot ball' : n + ' runs');
  if (n===4 || n===6) button.className = 'accent';
  button.onclick = () => score('bat',n);
  el('runs').append(button);
}
for (const [kind,label] of [['wd','Wide'],['nb','No ball'],['bye','Byes'],['lb','Leg byes'],['w','Wicket / Batter Out']]) {
  const button = document.createElement('button');
  button.textContent = label;
  if (kind === 'w') button.className = 'danger';
  button.onclick = kind === 'w' ? wicket : () => extra(kind);
  el('extras').append(button);
}
el('tournament').onclick = showTournament;
el('teams').onclick = manageTeams;
el('matches').onclick = showMatches;
el('new').onclick = newMatch;
el('display').onclick = displayOptions;
el('exit').onclick = () => display(false);
el('undo').onclick = undo;
el('players').onclick = players;
el('advance').onclick = advance;
el('swap').onclick = () => change(match => {const i = current(match); i.strike = 1-i.strike;});
window.addEventListener('storage', event => {
  if (event.key === KEY || event.key === null) {state = read();render();}
});
render();
