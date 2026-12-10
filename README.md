# Rep Tracker

Protótipo web que conta repetições pela câmera (agachamento, leg press, supino e rosca direta), com detecção de pose (MediaPipe Pose) rodando no próprio celular.

- Câmera ao vivo (frontal ou traseira, lente 0,5× quando existir, zoom 1–5×) ou vídeo gravado
- Detecção automática do exercício, com confirmação no fim da série
- Monitoramento contínuo: as séries abrem e fecham sozinhas (15 s sem repetição ou saindo do quadro), com tempo de descanso entre elas
- Trajetória da carga e velocidade média concêntrica por repetição (estimadas)
- Repetições válidas e parciais pela profundidade do joelho (ângulo em 3D)
- Tempo de descida e de subida, inclinação do tronco
- Séries separadas automaticamente, carga por série, histórico salvo no navegador

Para usar a câmera ao vivo, abra pelo GitHub Pages (HTTPS).

## Dados

Os dados ficam em um único documento JSON no `localStorage` do navegador (chave `rt_db`), separados por pessoa:

```json
{ "version": 1, "lastUser": "id", "users": { "id": { "name": "Fernando", "kg": { "squat": 60 },
  "workouts": [ { "date": "10/12/2026", "start": 0, "end": 0, "duration": 1800, "source": "ao vivo",
    "sets": [ { "ex": "squat", "kg": 60, "reps": 8, "valid": 7, "rest": 120, "chained": false, "vel": 0.6, "detail": [] } ] } ] } } }
```

Dá para baixar e importar esse JSON pela tela inicial. A mesma estrutura pode ir para um banco de verdade (Supabase, Firebase) depois.
