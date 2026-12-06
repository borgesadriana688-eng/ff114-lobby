# Modo sonda

Serve para descobrir o que o cliente pede, sem adivinhar.

## Como usar

1. Rode o servidor:  `npm start`
2. Aponte o cliente (APK) para ele
3. Abra o jogo e vá avançando nas telas
4. Veja o que ele pediu:

```bash
curl http://127.0.0.1:19134/__log
```

Cada linha mostra: hora, metodo, caminho, Host, tamanho e corpo.

## O que fazer com isso

Cada requisicao que aparece no log e uma rota que falta implementar.
Implemente uma, reinicie, avance mais uma tela, repita.

## Limite importante

Isso cobre so a parte HTTP (login, loja, backpack, lista de lobby).
A PARTIDA nao passa por HTTP: ela roda em UDP 10100 e o lobby em TCP 10010.
Nenhuma rota HTTP resolve isso.
