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
