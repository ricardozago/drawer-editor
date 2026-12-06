# Drawer Editor

Editor paramétrico 3D de organizadores e divisórias de gaveta que roda **100% no navegador** (HTML, CSS e JavaScript), sem necessidade de servidor ou instalação. Projetado para impressão 3D com geração de malha CSG estanque (*watertight*) diretamente no cliente.

🌐 **Demo online (GitHub Pages):** https://ricardozago.github.io/drawer-editor/

---

## ✨ Funcionalidades

- **Motor CAD no Navegador (`manifold-3d` WebAssembly)**:
  - Gera geometria sólida CSG estanque (*watertight*) diretamente no browser.
  - Cálculo em tempo real de volume ($\text{cm}^3$), peso estimado (PLA, PETG, ABS), quantidade de triângulos e tempo aproximado de impressão.
- **Editor 2D Interativo**:
  - Divida qualquer compartimento verticalmente, horizontalmente ou em grade 2×2.
  - Subdivisões recursivas (*caixas dentro de caixas*).
  - Arraste as divisórias na planta 2D **ou** digite a largura (**L**) e profundidade (**P**) exatas em milímetros na barra superior da célula.
  - Histórico completo com desfazer/refazer (`Ctrl+Z` / `Ctrl+Y`).
- **Visualizador 3D em Tempo Real (`Three.js`)**:
  - Rotação orbital, zoom, atalhos de câmera (Isométrica, Superior, Frontal).
  - Modo Raio-X e pré-visualização de empilhamento (*Stack Ghost*).
  - Alerta de área útil da mesa da impressora 3D (Bambu Lab, Creality, Prusa, Elegoo, Voron).
- **Recursos Paramétricos**:
  - **Padrão das Paredes**: Sólida, Favo de Mel (Hex), Furadinho Circular ou Fendas Verticais, com ajuste de furo, espaçamento e seleção de paredes.
  - **Altura das Divisórias**: Rebaixo percentual das paredes internas mantendo a borda externa alta.
  - **Scoop de Fundo**: Canto inferior arredondado para facilitar a retirada de parafusos e peças pequenas.
  - **Empilhável (*Stackable Rim*)**: Rebaixo na base e encaixe superior para empilhar bandejas.
  - **Puxador Frontal (*Finger Pull*)** e **Aba para Etiqueta (40°)**.
- **Exportação e Projetos**:
  - Download direto de **STL binário** e **3MF** prontos para fatiamento.
  - Salvar e abrir projetos em **JSON**.
  - 6 modelos prontos (*presets*) integrados.

---

## 🚀 Como Rodar Localmente

Como o projeto utiliza módulos ES (`<script type="module">`) e WebAssembly via CDN, sirva a pasta por HTTP local (não abra diretamente via `file://`):

```bash
python3 -m http.server 8080 --directory .
```

Depois acesse **http://localhost:8080** no navegador.

---

## 📂 Estrutura de Arquivos

```text
drawer-editor/
├── index.html     # Interface principal e imports (Three.js, OrbitControls, JSZip)
├── style.css      # Estilos da interface (Dark Maker UI)
├── app.js         # Editor 2D, visualizador 3D, controles e histórico (Undo/Redo)
├── cad-engine.js  # Motor CAD paramétrico em Manifold3D WASM + exportadores STL/3MF
├── presets.js     # Configuração padrão e modelos prontos
└── README.md      # Documentação do projeto
```

---

## 🖨️ Recomendações de Fatiamento

- **Altura de Camada:** `0.20 mm` ou `0.28 mm`
- **Paredes / Perímetros:** `3` a `4` perímetros
- **Preenchimento (Infill):** `15%` Gyroid ou Grid
- **Suportes:** Não necessários
