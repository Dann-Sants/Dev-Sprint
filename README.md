# DevSprint

Organizador pessoal de estudos criado para acompanhar minhas matérias da faculdade de Engenharia de Software (EAD), gerenciar revisões por unidade e manter anotações técnicas.

## Sobre o Projeto

Este projeto foi desenvolvido com o auxílio de Inteligência Artificial (Google AI Studio / Gemini) para **fins de aprendizado, organização pessoal e prática com Git e GitHub**.

Estou no início da minha jornada na programação — ainda não domino nenhuma linguagem — e utilizei este aplicativo como ferramenta real para organizar meu cronograma de estudos, revisar conteúdos através de perguntas e respostas e entender na prática como estruturar, proteger e versionar uma aplicação web.

## O que o App Faz

- **Cronograma Bimestral (8 semanas):** Divide os estudos entre semanas de leitura/anotações e semanas de revisão prática, com blocos de 2 dias por disciplina.
- **Unidades Editáveis:** Permite cadastrar e alterar o assunto de cada uma das 3 unidades por matéria.
- **Revisão Ativa com IA:** Gera sessões de perguntas e respostas (múltipla escolha e questões abertas avaliadas pela IA) baseadas no assunto da unidade selecionada.
- **Quadro Kanban & Timer:** Organiza tarefas de estudo e controla o tempo dedicado à leitura e à prática.
- **DevLog & Backup:** Bloco de anotações em Markdown com exportação e restauração de dados via arquivo `.json`.

## Tecnologias Utilizadas

- React + TypeScript + Tailwind CSS (Interface)
- Node.js + Express (Servidor backend e integração com a Gemini API)

## Como Rodar Localmente

1. Clone o repositório:
   ```bash
   git clone https://github.com/Dann-Sants/Dev-Sprint.git
   cd Dev-Sprint
   ```

2. Instale as dependências:
   ```bash
   npm install
   ```

3. Crie o arquivo `.env` a partir do `.env.example` e adicione sua chave da API do Gemini:
   ```env
   GEMINI_API_KEY=sua_chave_aqui
   APP_ACCESS_PIN=seu_pin_opcional
   ```

4. Inicie o servidor:
   ```bash
   npm run dev
   ```
   Abra `http://localhost:3000` no navegador.
