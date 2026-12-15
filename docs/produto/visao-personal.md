# Visão do personal — MVP

> Fatia do produto construída em 15/12/2026, na branch `personal-view`. É um **protótipo para o fundador clicar e sentir**, não um sistema pronto para produção. Contexto de produto: `usuarios-e-papeis.md` e `visao.md`.

## O que é esta fatia

O primeiro pedaço do lado **treinador** do rep-tracker: o personal abre o site, cria conta grátis, cadastra um aluno e passa a **enxergar o aluno** (quando entrou, quanto treina, o que relatou) sem planilha nem WhatsApp.

Entra no MVP:

- Cadastro e login do personal (e-mail + senha, depois nome).
- Registrar aluno (nome, e-mail, objetivo…). O sistema "envia" um convite (falso).
- Página de login do aluno (`/personal/aluno.html`) onde o aluno entra com o código do convite.
- Perfil do aluno: heatmap estilo GitHub de logins e treinos, timeline cronológica e anamnese.
- Importar anamnese a partir do CSV que o Google Forms exporta.

Fica de fora (de propósito): prescrição de treino, biblioteca de exercícios, avaliações físicas, fotos, pagamentos, IA, notificações reais, múltiplos treinadores, app do aluno completo.

## Princípio que guia tudo

> **O profissional pode mudar. A academia pode mudar. O objetivo pode mudar. O histórico acompanha o indivíduo.**
> (documento do fundador)

Consequências já refletidas no desenho, mesmo no protótipo:

- O **aluno é uma entidade própria**; o vínculo com o treinador é só uma chave (`trainer_id`). No futuro o vínculo vira uma relação separada (`CoachingRelationship`) e pode acabar sem apagar o histórico.
- Cada evento guarda **origem e data**. Dado importado (CSV) é marcado como importado e não se mistura com dado registrado pelo aluno.
- Anamnese nunca é "a ficha atual" sobrescrita: a ideia é **versionar** (resposta nova daqui a 6 meses não apaga a anterior). No MVP há só uma por aluno — ver "Em aberto".
- O treinador vê o que é necessário para acompanhar. **Abrir o app não é treinar**: o heatmap separa login de treino, porque "ausência de log não é prova de ausência de treino".

## Fluxo

1. **Personal** → `/personal/` → cria conta (e-mail + senha) → informa nome.
2. **Registrar aluno** → nome, e-mail, objetivo. O servidor cria o aluno, gera um código de convite e coloca um e-mail de convite na *outbox* (nada sai de verdade).
3. **Aluno** → `/personal/aluno.html` → entra com e-mail + código. Cada login vira um evento. O aluno também pode registrar um treino, que vira outro evento.
4. **Perfil do aluno** (visão do personal): primeiro e último acesso, treinos no mês, heatmap, timeline, anamnese.
5. **Anamnese**: o personal já tem o formulário no Google Forms. Exporta as respostas em CSV (Planilha → Arquivo → Baixar → CSV), cola ou sobe o arquivo no perfil do aluno; o sistema lê as colunas e mostra pergunta → resposta, na ordem do formulário. Exemplo: `exemplo-anamnese-forms.csv` (estrutura do formulário real, seção abaixo).

## O formulário real de anamnese

O primeiro formulário usado como referência é o Google Forms do próprio fundador (consultoria de musculação). Ele tem **11 seções** e **49 perguntas** (fora os títulos de seção e o texto da declaração):

| # | Seção | O que pergunta |
|---|---|---|
| 1 | Identificação | nome, nascimento, telefone/WhatsApp, profissão, sexo, altura, peso |
| 2 | Seus objetivos | objetivos (caixas de seleção), objetivo específico, motivo |
| 3 | Histórico de treinamento | pratica hoje, nível, tempo de musculação, já teve personal, exercícios que gosta e evita |
| 4 | Histórico de saúde | condições diagnosticadas, acompanhamento médico, medicamentos, cirurgias, lesões, restrições médicas |
| 5 | Dores e limitações | dor atual, região (caixas), intensidade 0–10, descrição |
| 6 | Sua rotina de treinamento | dias por semana, dias preferidos, tempo por treino, local, detalhes da rotina |
| 7 | Estrutura disponível | equipamentos (caixas) |
| 8 | Estilo de vida | sono (horas e qualidade 1–5), estresse 1–5, rotina profissional, outras atividades |
| 9 | Suas principais dificuldades | dificuldades (caixas), o que mais atrapalhou |
| 10 | Expectativas com a consultoria | expectativas, informação extra, comprometimento 1–10 |
| 11 | Declaração e consentimento | confirmação de veracidade e consentimento de uso (duas caixas de seleção) |

Tipos presentes: texto curto, parágrafo, data, múltipla escolha, caixas de seleção e escala. O formulário **não pergunta e-mail**: o Forms só exporta a coluna "Endereço de e-mail" se a coleta de e-mails estiver ligada. Para casar a resposta com o aluno, o importador deve usar o e-mail (se a coluna existir) e, na falta dele, o nome completo.

Como o Google Forms exporta o CSV (e o que o importador deve esperar):

- A primeira coluna é "Carimbo de data/hora"; depois vem "Endereço de e-mail" (se ligado) e **uma coluna por pergunta, com o texto exato da pergunta**. Títulos de seção não viram coluna.
- Caixas de seleção viram **uma célula** com as opções marcadas separadas por ", " (vírgula e espaço). Respostas livres também têm vírgula, então o parser precisa respeitar aspas.
- Pergunta sem resposta vira célula vazia. Escalas viram o número como texto.
- O arquivo vem em UTF-8 (às vezes com BOM) e as células entre aspas.

O arquivo `exemplo-anamnese-forms.csv` segue essa estrutura (51 colunas: carimbo, e-mail e as 49 perguntas) com três pessoas fictícias: Marina, Rafael e Luciana.

## Modelo de dados (SQLite local)

| Tabela | Para quê | Campos principais |
|---|---|---|
| `trainers` | Conta do personal | email (único), password_hash, name, cref, phone |
| `trainer_tokens` | Sessão do personal | token, trainer_id |
| `students` | Pessoa acompanhada | trainer_id, name, email, phone, goal, birthdate, invite_code; único por (trainer_id, email) |
| `student_tokens` | Sessão do aluno | token, student_id |
| `events` | Linha do tempo bruta | student_id, kind (login, treino…), at |
| `anamneses` | Respostas importadas | student_id, answers_json (pergunta → resposta), source (csv/manual), imported_at |
| `outbox` | E-mails "enviados" | to_email, subject, body, created_at |

Detalhes:

- Horários gravados em UTC; a API devolve em São Paulo; os dias do heatmap seguem São Paulo.
- `events` é o coração: heatmap, contadores e timeline são **derivados** dos eventos. Isso permite acrescentar novos tipos (avaliação, dor relatada, nota do treinador) sem mudar o desenho.
- `outbox` é o padrão "transactional outbox": o app grava a intenção de enviar e um worker enviaria. Aqui o worker não existe; dá para ler a fila em `GET /api/v1/dev/outbox`.
- Mapeamento para as entidades candidatas do doc do fundador: `trainers` ≈ TrainerProfile, `students` ≈ StudentProfile + Invitation, `events` ≈ ActivityEvent/TimelineEvent, `anamneses` ≈ AnamnesisResponse (sem FormTemplate/FormVersion ainda), `outbox` ≈ fila de mensagens.

## API (resumo)

Prefixo `/api/v1`. Servidor em Go, porta 8787, que também serve os arquivos estáticos do repositório.

- `POST /auth/signup`, `POST /auth/login`, `GET|PUT /me`
- `GET|POST /students`, `GET /students/{id}`, `GET /students/{id}/activity`
- `PUT /students/{id}/anamnese`, `POST /anamnese/import`
- `POST /student/login`, `POST /student/workout`
- `GET /dev/outbox`, `POST /dev/seed/{studentId}` (só para demo)

## O que é falso de propósito

- **E-mail**: não existe envio. O convite fica na *outbox* e só aparece pela rota de dev.
- **Autenticação**: sem verificação de e-mail, sem recuperação de senha, sem limite de tentativas, sem expiração de token, sem HTTPS, sem CORS pensado. Serve para testar o fluxo, **não pode ir para a internet assim**.
- **Convite**: o código de convite é o "segredo" do aluno; não há aceite do aluno nem termo de compartilhamento.
- **Dados de demo**: `/dev/seed` gera atividade fictícia para o heatmap não ficar vazio.
- **Banco**: um arquivo SQLite local, sem backup, sem criptografia.
- **Credencial do personal**: não há verificação de CREF.

## Privacidade (o que não dá para fingir)

Anamnese tem dado de saúde (lesões, medicamentos, doenças): **dado pessoal sensível na LGPD**. Mesmo em protótipo:

- Use só pessoas fictícias (o CSV de exemplo é inventado).
- O aluno precisa saber quais eventos o treinador vê. Hoje isso não está na tela.
- Antes de usar com gente real: base legal, consentimento específico, retenção, exportação e exclusão, isolamento por vínculo, auditoria e criptografia.

## Próximos passos

1. Aceite do aluno: ao entrar pelo convite, ele vê o que o personal enxerga e confirma.
2. E-mail de verdade (provedor transacional) com worker que consome a *outbox*, com retry.
3. Anamnese versionada: várias respostas por aluno, com diff (dor, objetivo, disponibilidade).
4. Importar a **estrutura** do formulário (perguntas) além das respostas, com revisão humana antes de gravar.
5. Painel da carteira: alunos ativos, em risco ("parou de treinar"), pendências, ordenação e filtro.
6. Treino prescrito vs. realizado e aderência em janela explícita.
7. Ligar o evento de treino ao app do aluno existente (sessões da câmera/manual).
8. Auth de verdade (hash forte, sessão com expiração, recuperação de senha, 2FA para o personal).
9. Separar identidade do aluno da relação com o treinador (`CoachingRelationship`, `AccessGrant`).
10. Notas privadas do treinador, separadas do que é compartilhável.

## Perguntas em aberto

- O aluno que já tem conta no app pessoa-física se vincula como? Convite casa com a conta existente por e-mail?
- Quando o vínculo acaba, o personal mantém acesso a quê, e por quanto tempo?
- Quem é dono da anamnese: o aluno ou o personal que montou o formulário? (A tese do produto aponta para o aluno.)
- Duas respostas do mesmo e-mail no CSV: substitui, acumula como versão ou pergunta ao personal? (Planejado: versão.)
- Formato de importação: CSV do Forms basta? E o Typeform, PDF e foto?
- Qual é a definição de "aluno em risco" (dias sem treinar? queda de aderência)? Hoje é só ilustração.
- Plano grátis: o limite de 5 alunos do doc do fundador vale no MVP?
- Quanta telemetria é demais? Primeiro acesso e treino sim; hora e local de cada abertura, provavelmente não.

> Estado do código: ver `server/` e `personal/`. Este documento descreve a intenção; se o código divergir, vale o código e este texto deve ser atualizado.
