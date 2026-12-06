/**
 * Drawer Editor - Default Configuration & Presets
 * Embedded directly for zero-backend static hosting (GitHub Pages & file://).
 */

window.DEFAULT_CONFIG = {
  width: 160.0,
  depth: 120.0,
  height: 40.0,
  wall_thickness: 2.0,
  floor_thickness: 2.0,
  outer_radius: 4.0,
  inner_radius: 2.0,
  scoop_radius: 2.5,
  partition_height: 100.0,
  stackable: true,
  stack_lip_height: 2.5,
  stack_lip_inset: 1.2,
  finger_pull: false,
  finger_pull_width: 32.0,
  finger_pull_depth: 12.0,
  label_holder: false,
  label_width: 60.0,
  label_height: 16.0,
  wall_pattern: "solid",
  pattern_hole_size: 3.0,
  pattern_spacing: 8.0,
  pattern_walls: "all",
  layout: {
    id: "root",
    direction: "vertical",
    ratios: [0.45, 0.55],
    children: [
      {
        id: "col-1",
        name: "Canetas / Lápis",
        scoop: true,
        partition_height_ratio: 1.0
      },
      {
        id: "col-2",
        direction: "horizontal",
        ratios: [0.5, 0.5],
        children: [
          {
            id: "cell-top-right",
            name: "Clips / Miudezas",
            scoop: true,
            partition_height_ratio: 1.0
          },
          {
            id: "cell-bot-right",
            name: "Post-it / Fita",
            scoop: true,
            partition_height_ratio: 1.0
          }
        ]
      }
    ]
  }
};

window.DRAWER_PRESETS = [
  {
    id: "bento_mesh",
    name: "🕸️ Drawer Mesh (Paredes Favo de Mel + Puxador)",
    description: "Paredes perfuradas em hexágono, puxador de dedo frontal, aba de etiqueta e divisórias rebaixadas a 75%",
    config: {
      width: 160,
      depth: 110,
      height: 45,
      wall_thickness: 2.2,
      floor_thickness: 2.0,
      outer_radius: 5.0,
      inner_radius: 2.5,
      scoop_radius: 3.0,
      partition_height: 75,
      stackable: true,
      stack_lip_height: 2.5,
      stack_lip_inset: 1.2,
      finger_pull: true,
      finger_pull_width: 34,
      finger_pull_depth: 12,
      label_holder: true,
      label_width: 55,
      label_height: 14,
      wall_pattern: "hex",
      pattern_hole_size: 3.0,
      pattern_spacing: 7.5,
      pattern_walls: "all",
      layout: {
        id: "root",
        direction: "vertical",
        ratios: [0.4, 0.6],
        children: [
          { id: "m-left", name: "Principal", scoop: true },
          {
            id: "m-right",
            direction: "horizontal",
            ratios: [0.5, 0.5],
            children: [
              { id: "m-r1", name: "Bolsa A", scoop: true },
              { id: "m-r2", name: "Bolsa B", scoop: true }
            ]
          }
        ]
      }
    }
  },
  {
    id: "bento_classic",
    name: "🍱 Organizador Clássico",
    description: "1 compartimento grande longitudinal + 2 médios + 2 pequenos para miudezas",
    config: {
      width: 180,
      depth: 130,
      height: 45,
      wall_thickness: 2.0,
      floor_thickness: 2.0,
      outer_radius: 5.0,
      inner_radius: 2.5,
      scoop_radius: 3.0,
      partition_height: 100,
      stackable: true,
      stack_lip_height: 2.5,
      stack_lip_inset: 1.2,
      finger_pull: false,
      label_holder: false,
      wall_pattern: "solid",
      pattern_hole_size: 3.0,
      pattern_spacing: 8.0,
      pattern_walls: "all",
      layout: {
        id: "root",
        direction: "vertical",
        ratios: [0.38, 0.62],
        children: [
          {
            id: "c-long",
            name: "Canetas / Talheres",
            scoop: true,
            partition_height_ratio: 1.0
          },
          {
            id: "right-block",
            direction: "horizontal",
            ratios: [0.5, 0.5],
            children: [
              {
                id: "c-mid-top",
                name: "Bloco Superior",
                scoop: true,
                partition_height_ratio: 1.0
              },
              {
                id: "bot-split",
                direction: "vertical",
                ratios: [0.5, 0.5],
                children: [
                  {
                    id: "c-sub-1",
                    name: "Miudezas A",
                    scoop: true,
                    partition_height_ratio: 1.0
                  },
                  {
                    id: "c-sub-2",
                    name: "Miudezas B",
                    scoop: true,
                    partition_height_ratio: 1.0
                  }
                ]
              }
            ]
          }
        ]
      }
    }
  },
  {
    id: "hardware_screws",
    name: "🔩 Caixa de Parafusos & Porcas (3x3)",
    description: "Grade de 9 nichos com scoop arredondado no fundo para puxar parafusos e porcas com a ponta dos dedos",
    config: {
      width: 150,
      depth: 150,
      height: 35,
      wall_thickness: 2.0,
      floor_thickness: 2.0,
      outer_radius: 3.0,
      inner_radius: 2.0,
      scoop_radius: 3.5,
      partition_height: 90,
      stackable: true,
      stack_lip_height: 2.5,
      stack_lip_inset: 1.2,
      finger_pull: false,
      label_holder: false,
      wall_pattern: "solid",
      pattern_hole_size: 3.0,
      pattern_spacing: 8.0,
      pattern_walls: "all",
      layout: {
        id: "root",
        direction: "horizontal",
        ratios: [0.333, 0.333, 0.334],
        children: [
          {
            id: "row-1",
            direction: "vertical",
            ratios: [0.333, 0.333, 0.334],
            children: [
              { id: "p-1", name: "M3x6", scoop: true },
              { id: "p-2", name: "M3x10", scoop: true },
              { id: "p-3", name: "M3x16", scoop: true }
            ]
          },
          {
            id: "row-2",
            direction: "vertical",
            ratios: [0.333, 0.333, 0.334],
            children: [
              { id: "p-4", name: "Porcas M3", scoop: true },
              { id: "p-5", name: "Arruelas", scoop: true },
              { id: "p-6", name: "Insertos Brass", scoop: true }
            ]
          },
          {
            id: "row-3",
            direction: "vertical",
            ratios: [0.333, 0.333, 0.334],
            children: [
              { id: "p-7", name: "M4x10", scoop: true },
              { id: "p-8", name: "M4x16", scoop: true },
              { id: "p-9", name: "Porcas M4", scoop: true }
            ]
          }
        ]
      }
    }
  },
  {
    id: "office_desk",
    name: "✏️ Organizador de Escritório",
    description: "Canetas longas, cartões, Post-it, clips e borrachas",
    config: {
      width: 200,
      depth: 140,
      height: 40,
      wall_thickness: 2.0,
      floor_thickness: 2.0,
      outer_radius: 4.0,
      inner_radius: 2.0,
      scoop_radius: 2.0,
      partition_height: 100,
      stackable: true,
      stack_lip_height: 2.5,
      stack_lip_inset: 1.2,
      finger_pull: true,
      finger_pull_width: 34,
      finger_pull_depth: 10,
      label_holder: false,
      wall_pattern: "solid",
      pattern_hole_size: 3.0,
      pattern_spacing: 8.0,
      pattern_walls: "all",
      layout: {
        id: "root",
        direction: "vertical",
        ratios: [0.32, 0.68],
        children: [
          {
            id: "c-pens",
            name: "Canetas & Marcadores",
            scoop: true
          },
          {
            id: "col-office-right",
            direction: "horizontal",
            ratios: [0.45, 0.55],
            children: [
              {
                id: "c-postit",
                name: "Post-it 76x76mm",
                scoop: false
              },
              {
                id: "bot-row-office",
                direction: "vertical",
                ratios: [0.5, 0.5],
                children: [
                  { id: "c-clips", name: "Clips de Papel", scoop: true },
                  { id: "c-eraser", name: "Borracha / PenDrive", scoop: true }
                ]
              }
            ]
          }
        ]
      }
    }
  },
  {
    id: "shallow_edc",
    name: "🎧 Bandeja EDC / Acessórios",
    description: "Bandeja baixa e moderna com puxador para gavetas rasas (chaves, AirPods, relógio)",
    config: {
      width: 170,
      depth: 110,
      height: 25,
      wall_thickness: 2.0,
      floor_thickness: 2.0,
      outer_radius: 6.0,
      inner_radius: 3.0,
      scoop_radius: 2.5,
      partition_height: 100,
      stackable: true,
      stack_lip_height: 2.0,
      stack_lip_inset: 1.2,
      finger_pull: true,
      finger_pull_width: 28,
      finger_pull_depth: 8,
      label_holder: false,
      wall_pattern: "solid",
      pattern_hole_size: 3.0,
      pattern_spacing: 8.0,
      pattern_walls: "all",
      layout: {
        id: "root",
        direction: "vertical",
        ratios: [0.5, 0.5],
        children: [
          { id: "edc-1", name: "Relógio / Óculos", scoop: true },
          {
            id: "edc-col2",
            direction: "horizontal",
            ratios: [0.5, 0.5],
            children: [
              { id: "edc-2", name: "AirPods / Fones", scoop: true },
              { id: "edc-3", name: "Chaves / Moedas", scoop: true }
            ]
          }
        ]
      }
    }
  },
  {
    id: "simple_single",
    name: "📦 Caixa Única (Sem divisórias)",
    description: "Bandeja lisa para armazenagem livre ou base organizadora",
    config: {
      width: 140,
      depth: 100,
      height: 45,
      wall_thickness: 2.4,
      floor_thickness: 2.0,
      outer_radius: 4.0,
      inner_radius: 2.0,
      scoop_radius: 2.5,
      partition_height: 100,
      stackable: true,
      stack_lip_height: 2.5,
      stack_lip_inset: 1.2,
      finger_pull: false,
      label_holder: false,
      wall_pattern: "solid",
      pattern_hole_size: 3.0,
      pattern_spacing: 8.0,
      pattern_walls: "all",
      layout: {
        id: "root",
        name: "Compartimento Principal",
        scoop: true
      }
    }
  }
];
