# Lobby base 1.114 (HTTP) + modo sonda

Base limpa de lobby HTTP para testes do cliente Free Fire 1.114.
Nao implementa autenticacao nem o protocolo proprietario do jogo.

## Rotas
- GET  /health
- GET  /api/version
- GET  /api/lobby
- POST /api/lobby/join
- POST /api/lobby/leave
- GET  /__log   -> lista tudo que o cliente pediu e ainda nao tem rota

## Modo sonda
Toda requisicao sem rota e gravada em requests.log e devolvida em /__log.
Use isso para descobrir o protocolo real em vez de adivinhar.

## Importante
A partida NAO passa por HTTP. Ela roda em UDP 10100 e o lobby de presenca
em TCP 10010. Nenhuma rota HTTP resolve isso.
