# Rede social de treino (ideia, estilo GymRats)

> Ideia dos fundadores (10/12/2026). **Ainda não implementado**: precisa de servidor com contas (Supabase ou similar), porque hoje os dados ficam só no aparelho.

## O que queremos
- **Perfil público**: foto, nome, bio, seguidores e seguindo, check-ins e sequência.
- **Calendário de check-ins com foto do treino**, como no GymRats. *A parte local já existe:* em Evolução → Calendário, cada dia treinado fica marcado e mostra a foto tirada ao concluir o treino.
- **Grupos**: criar um grupo, convidar amigos, ranking de check-ins do grupo e desafios (ex.: "20 treinos em dezembro").
- **Postar treinos**: um card do treino (exercícios, volume, duração, mapa dos músculos trabalhados) para o feed ou para os stories.
- **Treinar com amigos**: ver quem está treinando agora, combinar treino, curtir e comentar.

## Base que já existe no app
- Calendário com foto do dia e foto ao concluir o treino.
- Mapa muscular (Evolução → Equilíbrio muscular), que pode virar a arte do card de compartilhamento.
- Sequência de dias e contagem de treinos.

## Para construir
1. Backend com contas (e-mail ou Google/Apple), perfis e armazenamento de fotos.
2. Seguir, grupos, convites por link.
3. Feed com posts de treino, curtidas e comentários; ranking por grupo.
4. Moderação e privacidade (perfil público ou privado; LGPD).
