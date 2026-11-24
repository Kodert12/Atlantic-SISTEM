/** Utilidades compartidas: shared/feedback.js */
function toast(t){
  let n=document.createElement('div');
  n.className='toast';
  n.textContent=t;
  document.body.append(n);
  setTimeout(()=>n.remove(),2400)
}
function icon(n){
  return ({
    dashboard:'◫',
    clients:'♙',
    members:'♛',
    promos:'◆',
    incidents:'☏',
    reports:'▥',
    settings:'⚙',
    visits:'◷',
    finance:'▤'
  })[n]||'•'
}
