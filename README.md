# Pattern Studio

Aplicativo web local para criação estrutural de **patterns**, simetrias, tesselações multi-polígonos e mosaicos no estilo **M.C. Escher**, integrado a um fluxo prático de ida e volta com **Adobe Photoshop** e **Adobe Illustrator**.

---

## Como Abrir no Dia a Dia (Windows)

1. Dê dois cliques em **`Launch_PatternStudio.vbs`** (ou **`Launch_PatternStudio.bat`**) dentro da pasta `pattern-studio`.
2. Ele inicia um servidor estático local (`http://localhost:5173`) **totalmente oculto (sem janela preta de terminal)** e abre o **Pattern Studio** no Microsoft Edge ou Google Chrome em **modo janela de aplicativo**.
3. Ao fechar a janela do **Pattern Studio**, o servidor local se encerra automaticamente em ~2 segundos, sem deixar nada aberto em segundo plano.
4. **Dica de Atalho:** Clique com o botão direito em `Launch_PatternStudio.vbs` → **Enviar para → Área de trabalho (criar atalho)** para fixá-lo na Área de Trabalho ou na Barra de Tarefas.
5. *(Se você ou uma IA alterar o código-fonte do app no futuro, rode `npm.cmd run build` na pasta `pattern-studio` para atualizar a versão servida pelo launcher.)*

> Tudo roda **100% localmente e offline** no seu computador — sem precisar de internet, contas ou logins.

---

## Principais Recursos

* **Grids & 17 Simetrias Wallpaper (`Grids`):**
  * 9 malhas base (`Quadrado`, `Retangular`, `Tijolo H/V`, `Losangular`, `Paralelogramo`, `Hexagonal Pontudo/Plano`, `Triangular`).
  * Todos os 17 grupos de simetria plana (`p1` até `p6m`) com eixos de espelho, *glide* e centros de rotação.
  * **Matriz de Rotação por Tile (`2x2` / `3x3`)** para padrões estilo *Truchet*.
* **15 Padrões Multi-Polígonos (`Multi`):**
  * Todas as 8 tesselações Arquimedianas (`4.8.8`, `3.6.3.6`, `3.12.12`, `3.4.6.4`, `4.6.12`, `3.3.3.4.4`, `3.3.4.3.4`, `3.3.3.3.6`).
  * Pentagonal do Cairo, Pentagonal Floret, Rhombille (Cubos 3D), Estrelas Islâmicas e os quasi-periódicos **Penrose P3** e **Penrose P2**.
* **Modo M.C. Escher (`Escher` / tecla `E`):**
  * 9 presets de arestas pareadas (`TTTT`, `TGTG`, `GGGG`, `CCCC`, `C4C4`, `C3C3C3`, `TTT`, `C6` e `4.8.8 Escher` multi-slot).
  * Esculpa as curvas Bezier nas bordas sólidas e veja o encaixe sincronizado em tempo real com coloração alternada de 2, 3 ou 4 cores.
* **Desenho & Diagnóstico Visual:**
  * Primitivas (`R/O/T/Y/S/L`), Caneta Bezier (`P`), Mão Livre → Bezier (`B`), Edição de Nós (`A`), Paleta Global de cores vinculadas e **Seamless Wrap** automático nas bordas.
  * **Split View (`\`):** edição de perto à esquerda + preview panorâmico ao vivo à direita.
  * **Teste de Valor / Silhueta (`K`):** alterna entre Normal, Escala de Cinza (`P&B`) e Alto Contraste (`Silhueta`).

---

## Fluxo 1:1 com Photoshop e Illustrator

1. Clique em **Exportar → Template Photoshop**, escolha o Slot e a **Sangria (`15%` recomendado)** e baixe o PNG.
2. Pinte ou refine no **Photoshop** em uma nova camada, oculte a camada guia e exporte como PNG.
3. Arraste o PNG de volta para o canvas (ou clique em **Reimportar (1:1)** na aba **Desenho**): ele encaixa automaticamente `1:1` na posição exata! Use **Substituir Imagem (Hot-Swap)** para atualizar com 1 clique após novos retoques.
4. Para exportar módulos repetíveis para jogos ou *Definir Padrão* no Photoshop, use **Exportar → Módulo Seamless** (calcula o menor retângulo exato mesmo em grades hexagonais/Escher).
5. Para levar curvas e silhuetas vetoriais ao **Illustrator**, use **Exportar → Vetorial SVG**.

---

## Salvamento e Backup (`.pattern.json`)

* **Autosave + Biblioteca Interna (`Projetos`):** seu rascunho atual é salvo automaticamente no navegador (`IndexedDB`), e você pode salvar, renomear, duplicar e organizar projetos com miniatura clicando em **Salvar** (`Ctrl+S`) ou **Projetos**.
* **Backup no Google Drive:** dentro de **Projetos**, clique em **Backup .json** para salvar o projeto completo (incluindo bitmaps e curvas Escher) em uma pasta sua (como `G:\Meu Drive\Meus Patterns\`).

---

## Atalhos Principais

| Atalho | Ação |
| :--- | :--- |
| `Espaço + Arrastar` / `Scroll` | Mover câmera (Pan) / Zoom |
| `0` | Centralizar câmera |
| `V` / `A` / `E` / `H` | Selecionar / Editar Nós / Esculpir Escher / Pan |
| `P` / `B` | Caneta Bezier / Mão Livre → Bezier |
| `R` / `O` / `T` / `Y` / `S` / `L` | Retângulo / Elipse / Triângulo / Polígono / Estrela / Linha |
| `G` / `N` / `C` / `M` | Guias / Imã / Cores Alternadas / Motivo Teste |
| `\` / `K` | Split View / Teste de Valor (P&B & Silhueta) |
| `Ctrl+S` / `Ctrl+Z` / `Ctrl+Y` | Salvar / Desfazer / Refazer |
| `Ctrl+D` / `Ctrl+C` / `Ctrl+V` / `Del` | Duplicar / Copiar / Colar / Excluir |

---

## Créditos e Licença

* **Autor:** Eric Schröder Flório (`ericsflorio@gmail.com`)
* **Licença do Software:** [PolyForm Noncommercial License 1.0.0](LICENSE) — você pode usar, estudar e modificar o código-fonte livremente para fins não comerciais, desde que mantenha os créditos ao autor original.
* **Direitos sobre suas criações:** esta licença se aplica apenas ao código-fonte e ao aplicativo **Pattern Studio**. Os patterns, imagens PNG e arquivos SVG criados por você na ferramenta pertencem **100% a você**, inclusive para uso comercial.
