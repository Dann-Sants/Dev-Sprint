import {
  Subject,
  WeekConfig,
  Task,
  DevLogEntry,
  Flashcard,
  DayOfWeek,
  SubjectId,
  GitFocusSession,
  DevSprintState,
} from '../types';

export const INITIAL_SUBJECTS: Subject[] = [
  {
    id: 'sub-1',
    name: 'Banco de Dados Relacional',
    shortCode: 'BDR',
    color: 'cyan',
    accentHex: '#6366f1',
    professor: 'Dr. Valter Silveira',
    units: [
      {
        unitNumber: 1,
        topic: 'Modelagem ER, Cardinalidades e Álgebra Relacional',
        notes: 'Entidades, atributos, chaves primárias/estrangeiras e relações 1:1, 1:N e N:M.',
      },
      {
        unitNumber: 2,
        topic: 'Normalização (1FN, 2FN, 3FN) e DDL/DML SQL',
        notes: 'Dependências funcionais, eliminação de redundâncias e CREATE TABLE com constraints.',
      },
      {
        unitNumber: 3,
        topic: 'JOINs Avançados, Índices B-Tree e Transações ACID',
        notes: 'Consultas analíticas, planos de execução e níveis de isolamento.',
      },
    ],
  },
  {
    id: 'sub-2',
    name: 'Engenharia de Requisitos',
    shortCode: 'REQ',
    color: 'emerald',
    accentHex: '#6366f1',
    professor: 'Dra. Camila Prado',
    units: [
      {
        unitNumber: 1,
        topic: 'Elicitação de Requisitos, Personas e Histórias INVEST',
        notes: 'Entrevistas com stakeholders, mapa de empatia e critérios de aceite claros.',
      },
      {
        unitNumber: 2,
        topic: 'Requisitos Funcionais vs Não-Funcionais e Matriz RTM',
        notes: 'Especificação de RNFs mensuráveis e rastreabilidade ponta a ponta.',
      },
      {
        unitNumber: 3,
        topic: 'BDD com Gherkin e Prototipação Iterativa',
        notes: 'Cenários Dado/Quando/Então e validação contínua de fluxos de UX.',
      },
    ],
  },
  {
    id: 'sub-3',
    name: 'Algoritmos e Estruturas de Dados',
    shortCode: 'AED',
    color: 'violet',
    accentHex: '#6366f1',
    professor: 'Prof. Henrique Meireles',
    units: [
      {
        unitNumber: 1,
        topic: 'Complexidade Assintótica Big-O e Arrays Dinâmicos',
        notes: 'Análise de pior caso O(n), O(log n) e custo amortizado de realocação.',
      },
      {
        unitNumber: 2,
        topic: 'Listas Encadeadas, Pilhas, Filas e Tabelas Hash',
        notes: 'Ponteiros, LIFO/FIFO e tratamento de colisões com Separate Chaining.',
      },
      {
        unitNumber: 3,
        topic: 'Árvores Binárias de Busca (BST) e Travessias em Grafos',
        notes: 'In-order, Pre-order, BFS, DFS e caminhos mínimos.',
      },
    ],
  },
];

export const WEEKS_SCHEDULE: WeekConfig[] = [
  {
    weekNumber: 1,
    unitNumber: 1,
    phase: 'reading_notes',
    phaseLabel: 'Semana A · Ingestão e Leitura Ativa (Unidade 1)',
    phaseDescription:
      'Foco na leitura das apostilas universitárias, síntese de conceitos e anotações técnicas no DevLog.',
    isOddWeek: true,
  },
  {
    weekNumber: 2,
    unitNumber: 1,
    phase: 'code_deepening',
    phaseLabel: 'Semana B · Aprofundamento e Prática (Unidade 1)',
    phaseDescription:
      'Aplicação prática dos conceitos da Unidade 1 em exercícios, diagramas ou código versionado no GitHub.',
    isOddWeek: false,
  },
  {
    weekNumber: 3,
    unitNumber: 2,
    phase: 'reading_notes',
    phaseLabel: 'Semana A · Ingestão e Leitura Ativa (Unidade 2)',
    phaseDescription:
      'Leitura estruturada da Unidade 2, mapeamento de lacunas conceituais e fichamento de referência.',
    isOddWeek: true,
  },
  {
    weekNumber: 4,
    unitNumber: 2,
    phase: 'code_deepening',
    phaseLabel: 'Semana B · Aprofundamento e Prática (Unidade 2)',
    phaseDescription:
      'Execução prática da Unidade 2 mantendo o equilíbrio 40/60 no GitFocus.',
    isOddWeek: false,
  },
  {
    weekNumber: 5,
    unitNumber: 3,
    phase: 'reading_notes',
    phaseLabel: 'Semana A · Ingestão e Leitura Ativa (Unidade 3)',
    phaseDescription:
      'Última unidade do bimestre: leitura crítica, mapeamento de dependências e estudo de casos.',
    isOddWeek: true,
  },
  {
    weekNumber: 6,
    unitNumber: 3,
    phase: 'code_deepening',
    phaseLabel: 'Semana B · Aprofundamento e Prática (Unidade 3)',
    phaseDescription:
      'Consolidação prática da Unidade 3 em entregáveis, APIs ou algoritmos no portfólio.',
    isOddWeek: false,
  },
  {
    weekNumber: 7,
    unitNumber: null,
    phase: 'review',
    phaseLabel: 'Semana 7 · Revisão Ativa e Fechamento de Lacunas',
    phaseDescription:
      'Revisão intensiva das matérias via Flashcards de repetição espaçada e resolução de simulados.',
    isOddWeek: true,
  },
  {
    weekNumber: 8,
    unitNumber: null,
    phase: 'final_exams',
    phaseLabel: 'Semana 8 · Provas Finais + Deploy & Portfólio',
    phaseDescription:
      'Submissão das avaliações formais do EAD e publicação final da documentação e projetos no GitHub.',
    isOddWeek: false,
  },
];

export const DAYS_MAPPING: Record<
  DayOfWeek,
  { label: string; subjectId: SubjectId | null; subjectIndex: number | null; focusType: string }
> = {
  mon: {
    label: 'Segunda-feira',
    subjectId: 'sub-1',
    subjectIndex: 0,
    focusType: 'Foco Matéria 1',
  },
  tue: {
    label: 'Terça-feira',
    subjectId: 'sub-1',
    subjectIndex: 0,
    focusType: 'Foco Matéria 1',
  },
  wed: {
    label: 'Quarta-feira',
    subjectId: 'sub-2',
    subjectIndex: 1,
    focusType: 'Foco Matéria 2',
  },
  thu: {
    label: 'Quinta-feira',
    subjectId: 'sub-2',
    subjectIndex: 1,
    focusType: 'Foco Matéria 2',
  },
  fri: {
    label: 'Sexta-feira',
    subjectId: 'sub-3',
    subjectIndex: 2,
    focusType: 'Foco Matéria 3',
  },
  sat: {
    label: 'Sábado',
    subjectId: 'sub-3',
    subjectIndex: 2,
    focusType: 'Foco Matéria 3',
  },
  sun: {
    label: 'Domingo',
    subjectId: null,
    subjectIndex: null,
    focusType: 'Sprint Review & Retrospectiva Semanal (Descanso)',
  },
};

export const INITIAL_TASKS: Task[] = [
  {
    id: 'task-1',
    title: 'Leitura do Capítulo 1: Álgebra Relacional e Cardinalidades',
    description:
      'Estudo do livro texto de Elmasri & Navathe e resolução dos exercícios conceituais 1 a 12.',
    subjectId: 'sub-1',
    week: 1,
    unitNumber: 1,
    tag: 'teoria',
    points: 2,
    status: 'done',
    requiresGit: false,
    createdAt: '2026-10-01T10:00:00Z',
    completedAt: '2026-10-02T18:30:00Z',
    acceptanceCriteria: [
      { id: 'ac-1', text: 'Resumo das operações de seleção (σ) e projeção (π) no DevLog', done: true },
      { id: 'ac-2', text: 'Mapeamento visual de cardinalidades 1:1, 1:N e N:M', done: true },
    ],
  },
  {
    id: 'task-2',
    title: 'Modelar Diagrama ER de E-Commerce no Draw.io/Mermaid',
    description:
      'Criar modelo conceitual com Entidades Clientes, Pedidos, Itens do Pedido, Produtos e Pagamentos.',
    subjectId: 'sub-1',
    week: 1,
    unitNumber: 1,
    tag: 'pratica',
    points: 3,
    status: 'done',
    requiresGit: false,
    createdAt: '2026-10-02T14:00:00Z',
    completedAt: '2026-10-03T20:15:00Z',
    acceptanceCriteria: [
      { id: 'ac-3', text: 'Definir chaves primárias compostas para tabela associativa N:M', done: true },
      { id: 'ac-4', text: 'Exportar diagrama em SVG ou PNG para documentação', done: true },
    ],
  },
  {
    id: 'task-3',
    title: 'Elicitação: Entrevista com Stakeholder Fictício para SaaS',
    description:
      'Conduzir simulação de levantamento de requisitos de um sistema de gestão de estúdios musicais.',
    subjectId: 'sub-2',
    week: 1,
    unitNumber: 1,
    tag: 'teoria',
    points: 2,
    status: 'done',
    requiresGit: false,
    createdAt: '2026-10-03T09:00:00Z',
    completedAt: '2026-10-04T17:00:00Z',
    acceptanceCriteria: [
      { id: 'ac-5', text: 'Criar 3 personas primárias detalhadas', done: true },
      { id: 'ac-6', text: 'Listar dores e objetivos de negócio no DevLog', done: true },
    ],
  },
  {
    id: 'task-4',
    title: 'Implementação: Schema Prisma ORM + Docker Compose Postgres',
    description:
      'Transformar modelo ER de Banco de Dados em migrations reais com integridade referencial rigorosa.',
    subjectId: 'sub-1',
    week: 2,
    unitNumber: 1,
    tag: 'pratica',
    points: 5,
    status: 'review',
    requiresGit: true,
    gitCommitHash: '9c81b3f',
    gitRepoUrl: 'https://github.com/student/devsprint-portfolio/commit/9c81b3f',
    createdAt: '2026-10-06T11:00:00Z',
    acceptanceCriteria: [
      { id: 'ac-7', text: 'Arquivo docker-compose.yml rodando Postgres 16', done: true },
      { id: 'ac-8', text: 'Schema Prisma com onDelete: Cascade em tabelas filhas', done: true },
      { id: 'ac-9', text: 'Migration executada sem avisos de integridade', done: true },
    ],
  },
  {
    id: 'task-5',
    title: 'Escrever 8 Histórias de Usuário no padrão INVEST com BDD',
    description:
      'Especificar histórias de checkout, catálogo e autenticação usando cenários Gherkin Dado/Quando/Então.',
    subjectId: 'sub-2',
    week: 2,
    unitNumber: 1,
    tag: 'teoria',
    points: 3,
    status: 'in_progress',
    requiresGit: false,
    createdAt: '2026-10-07T08:30:00Z',
    acceptanceCriteria: [
      { id: 'ac-10', text: 'Garantir que cada história seja independente e estimável', done: true },
      { id: 'ac-11', text: 'Adicionar pelo menos 2 cenários Gherkin por história', done: false },
      { id: 'ac-12', text: 'Validar matriz de priorização MoSCoW', done: false },
    ],
  },
  {
    id: 'task-6',
    title: 'Benchmark de Performance: Array Dinâmico vs LinkedList',
    description:
      'Implementar em TypeScript/Node um teste de estresse medindo inserções no início vs final com console.time.',
    subjectId: 'sub-3',
    week: 2,
    unitNumber: 1,
    tag: 'pratica',
    points: 5,
    status: 'todo',
    requiresGit: true,
    createdAt: '2026-10-08T10:00:00Z',
    acceptanceCriteria: [
      { id: 'ac-13', text: 'Classe SinglyLinkedList com métodos append e prepend', done: false },
      { id: 'ac-14', text: 'Script de benchmark comparando 100.000 nós vs Array nativo', done: false },
      { id: 'ac-15', text: 'Demonstrar visualmente o impacto de O(1) vs O(n)', done: false },
    ],
  },
  {
    id: 'task-7',
    title: 'Curso Livre: Full Stack TypeScript - Autenticação JWT',
    description:
      'Aulas 14 a 22 com implementação de refresh tokens e middleware de proteção.',
    subjectId: 'sub-2',
    week: 2,
    unitNumber: 1,
    tag: 'curso',
    points: 3,
    status: 'todo',
    requiresGit: true,
    createdAt: '2026-10-08T14:00:00Z',
    acceptanceCriteria: [
      { id: 'ac-16', text: 'Compreender ciclo de vida do access token vs refresh token', done: false },
      { id: 'ac-17', text: 'Implementar middleware de autenticação no Express', done: false },
    ],
  },
  {
    id: 'task-8',
    title: 'Normalização 3FN: Caso Prático de Faturamento Universitário',
    description:
      'Leitura teórica da Unidade 2 sobre dependências funcionais parciais e transitivas.',
    subjectId: 'sub-1',
    week: 3,
    unitNumber: 2,
    tag: 'teoria',
    points: 2,
    status: 'todo',
    requiresGit: false,
    createdAt: '2026-10-09T09:00:00Z',
    acceptanceCriteria: [
      { id: 'ac-18', text: 'Identificar violações de 2FN e decompor tabelas', done: false },
      { id: 'ac-19', text: 'Remover dependências transitivas para atingir 3FN', done: false },
    ],
  },
  {
    id: 'task-9',
    title: 'Implementação de Tabela Hash com Tratamento de Colisões',
    description:
      'Construir estrutura HashMap do zero implementando Separate Chaining com LinkedLists.',
    subjectId: 'sub-3',
    week: 4,
    unitNumber: 2,
    tag: 'pratica',
    points: 5,
    status: 'todo',
    requiresGit: true,
    createdAt: '2026-10-10T15:00:00Z',
    acceptanceCriteria: [
      { id: 'ac-20', text: 'Função hash determinística com distribuição uniforme', done: false },
      { id: 'ac-21', text: 'Mecanismo de redimensionamento dinâmico (rehashing)', done: false },
    ],
  },
];

export const INITIAL_DEVLOGS: DevLogEntry[] = [
  {
    id: 'devlog-1',
    week: 1,
    subjectId: 'sub-1',
    title: 'Modelagem Conceitual vs Lógica & A Armadilha de Relações N:M',
    updatedAt: '2026-10-02T19:40:00Z',
    tags: ['Banco de Dados', 'Modelagem ER', 'Prisma ORM'],
    content: `### Resumo da Sessão de Estudo EAD
Hoje fechei o estudo da **Unidade 1** de Banco de Dados Relacional. O foco foi a transição entre o modelo conceitual (DER) e o modelo físico executável em SGBD.

#### Principais Aprendizados:
1. **Relações N:M exigem tabela associativa pivot**:
   - Armazenar listas de IDs em texto viola a 1ª Forma Normal.
   - Tabela intermediária \`pedidos_produtos\` com chave composta \`(pedido_id, produto_id)\`.
2. **Integridade Referencial**:
   - Em registros fiscais, preferir Soft Delete (\`deleted_at\`) ao invés de \`ON DELETE CASCADE\`.`,
  },
  {
    id: 'devlog-2',
    week: 1,
    subjectId: 'sub-2',
    title: 'Elicitação Técnica: Por que INVEST e BDD evitam retrabalho',
    updatedAt: '2026-10-04T16:15:00Z',
    tags: ['Requisitos', 'INVEST', 'Gherkin', 'BDD'],
    content: `### Anotações Técnicas de Requisitos (Unidade 1)
Um requisito ambíguo custa significativamente mais caro quando descoberto em produção.

#### Critérios INVEST:
- **I**ndependent · **N**egotiable · **V**aluable · **E**stimable · **S**mall · **T**estable

\`\`\`gherkin
Cenário: Tentativa de checkout com estoque zerado
  Dado que o cliente adicionou o produto ao carrinho
  Quando o cliente clica em "Finalizar Compra"
  Então o sistema deve informar "Item esgotado"
\`\`\``,
  },
  {
    id: 'devlog-3',
    week: 2,
    subjectId: 'sub-3',
    title: 'Desmistificando Big-O: Arrays vs Listas Encadeadas na Prática',
    updatedAt: '2026-10-07T21:00:00Z',
    tags: ['Algoritmos', 'Big-O', 'Estruturas de Dados'],
    content: `### Benchmark de Alocação de Memória
Inserir no início de um Array é **O(n)** por exigir deslocamento dos elementos. Em uma LinkedList, alterar o ponteiro \`head\` é **O(1)**.

- 50.000 inserções com \`Array.unshift()\`: ~1.420ms
- 50.000 inserções com \`LinkedList.prepend()\`: ~18ms`,
  },
];

export const INITIAL_FLASHCARDS: Flashcard[] = [
  {
    id: 'fc-1',
    subjectId: 'sub-1',
    unit: 1,
    question: 'Qual a diferença entre Chave Primária (PK) e Chave Candidata?',
    answer:
      'Chaves candidatas são todas as colunas ou combinações que identificam univocamente uma tupla. A Chave Primária é a candidata eleita para ser o identificador mestre da tabela.',
    difficulty: 'easy',
  },
  {
    id: 'fc-2',
    subjectId: 'sub-1',
    unit: 2,
    question: 'O que define a 2ª Forma Normal (2FN)?',
    answer:
      'A tabela deve estar na 1FN e nenhum atributo não-chave pode depender parcialmente de uma chave primária composta.',
    difficulty: 'medium',
  },
  {
    id: 'fc-3',
    subjectId: 'sub-1',
    unit: 3,
    question: 'O que significa a sigla ACID em transações de banco de dados?',
    answer:
      'Atomicidade (tudo ou nada), Consistência (regras válidas), Isolamento (concorrência controlada) e Durabilidade (persistência após commit).',
    difficulty: 'easy',
  },
  {
    id: 'fc-4',
    subjectId: 'sub-2',
    unit: 1,
    question: 'Quais são as três seções essenciais da sintaxe Gherkin para BDD?',
    answer:
      'GIVEN (Dado que — contexto inicial), WHEN (Quando — ação/evento) e THEN (Então — resultado observável).',
    difficulty: 'easy',
  },
  {
    id: 'fc-5',
    subjectId: 'sub-2',
    unit: 2,
    question: 'Dê 3 exemplos práticos de Requisitos Não-Funcionais (RNF) mensuráveis.',
    answer:
      'Latência p95 abaixo de 200ms sob 500 RPS; hashing de senhas com Argon2id; disponibilidade SLA de 99,9%.',
    difficulty: 'medium',
  },
  {
    id: 'fc-6',
    subjectId: 'sub-3',
    unit: 1,
    question: 'Qual a complexidade de busca em Array não ordenado vs Busca Binária em Array ordenado?',
    answer: 'Array não ordenado: O(n). Array ordenado com busca binária: O(log n).',
    difficulty: 'easy',
  },
  {
    id: 'fc-7',
    subjectId: 'sub-3',
    unit: 2,
    question: 'Como funciona o tratamento de colisão por Encadeamento Separado em Hash Tables?',
    answer:
      'Cada bucket armazena uma lista encadeada; chaves com o mesmo índice hash são adicionadas à lista daquele bucket.',
    difficulty: 'hard',
  },
  {
    id: 'fc-8',
    subjectId: 'sub-3',
    unit: 3,
    question: 'Qual a propriedade invariante de uma Árvore Binária de Busca (BST)?',
    answer:
      'Para qualquer nó N, todas as chaves à esquerda são menores que N e todas as chaves à direita são maiores que N.',
    difficulty: 'medium',
  },
];

export const DEFAULT_SESSIONS: GitFocusSession[] = [
  {
    id: 'sess-init-1',
    mode: 'consumption',
    durationSeconds: 1500,
    completedAt: new Date(Date.now() - 3600000).toISOString(),
    subjectId: 'sub-1',
    notes: 'Leitura de Álgebra Relacional',
  },
  {
    id: 'sess-init-2',
    mode: 'creation',
    durationSeconds: 2250,
    completedAt: new Date().toISOString(),
    subjectId: 'sub-1',
    notes: 'Código de modelagem ER no Prisma',
  },
];

export const INITIAL_STATE: DevSprintState = {
  currentWeek: 2,
  activeUnit: 1,
  studentName: 'Daniel de Sousa',
  subjects: INITIAL_SUBJECTS,
  tasks: INITIAL_TASKS,
  devLogs: INITIAL_DEVLOGS,
  flashcards: INITIAL_FLASHCARDS,
  sessions: DEFAULT_SESSIONS,
  activeReviewSession: null,
};
