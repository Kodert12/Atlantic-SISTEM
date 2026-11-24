/** Utilidades compartidas: shared/game-catalog.js */

function gameIcon(name){
  return (GAME_CATALOG.find(g=>g.name===name)||{
    icon:'◇'
  }).icon
}

function gameArea(name){
  return (GAME_CATALOG.find(g=>g.name===name)||{
    area:'Por clasificar'
  }).area
}
