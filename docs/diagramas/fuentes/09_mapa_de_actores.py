"""Mapa de actores de CONEXSUR (docs/diagramas/09_mapa_de_actores.png).

Dibuja con matplotlib los tres actores del registro de stakeholders de la Gestión Ágil (equipo de desarrollo, CONEXSUR y
usuarios finales), con su influencia, su interés y la relación entre ellos.
Uso:  pip install matplotlib && python3 docs/diagramas/fuentes/09_mapa_de_actores.py
Escribe docs/diagramas/09_mapa_de_actores.png (junto a los demás diagramas).
"""
import os

SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "09_mapa_de_actores.png")

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

NAVY, BLUE, LIGHT, GRAY = "#0B2942", "#1C6FB0", "#EAF2F8", "#475569"
fig, ax = plt.subplots(figsize=(9, 5.6), dpi=200)
ax.set_xlim(0, 10); ax.set_ylim(0, 6.2); ax.axis("off")

def nodo(x, y, w, h, titulo, l1, l2, fill):
    ax.add_patch(FancyBboxPatch((x - w / 2, y - h / 2), w, h, boxstyle="round,pad=0.02,rounding_size=0.18",
                                fc=fill, ec=NAVY, lw=1.6, zorder=3))
    ax.text(x, y + 0.32, titulo, ha="center", va="center", fontsize=11.5, fontweight="bold", color=NAVY, zorder=4)
    ax.text(x, y - 0.05, l1, ha="center", va="center", fontsize=8.6, color=GRAY, zorder=4)
    ax.text(x, y - 0.38, l2, ha="center", va="center", fontsize=8.6, color=GRAY, zorder=4)

def flecha(p, q, texto, dx=0, dy=0, rad=0.0, ls="-", both=False):
    ax.add_patch(FancyArrowPatch(p, q, arrowstyle="<|-|>" if both else "-|>", mutation_scale=16, lw=1.8,
                                 color=BLUE, linestyle=ls, connectionstyle=f"arc3,rad={rad}", zorder=2))
    mx, my = (p[0] + q[0]) / 2 + dx, (p[1] + q[1]) / 2 + dy
    ax.text(mx, my, texto, ha="center", va="center", fontsize=8.3, color=NAVY, zorder=5,
            bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="#CBD5E1", lw=0.8))

nodo(2.2, 4.7, 3.4, 1.35, "Equipo de desarrollo", "Renato Huaiquil (PO) · Tomás Galdames", "Influencia: Alta  ·  Interés: Alto", LIGHT)
nodo(7.8, 4.7, 3.4, 1.35, "CONEXSUR", "Cliente", "Influencia: Alta  ·  Interés: Alto", LIGHT)
nodo(5.0, 1.35, 3.8, 1.35, "Usuarios finales", "Clientes y técnicos de CONEXSUR", "Influencia: Media  ·  Interés: Alto", LIGHT)

flecha((3.95, 4.95), (6.05, 4.95), "Entrega incrementos", dy=0.32)
flecha((6.05, 4.45), (3.95, 4.45), "Requisitos y validación", dy=-0.32)
flecha((7.2, 3.98), (5.85, 2.05), "Atiende, agenda y cobra", dx=1.05, dy=0.0)
flecha((4.1, 2.05), (2.7, 3.98), "Uso, datos y retroalimentación", dx=-1.15, dy=0.0, ls="--")
ax.text(5.0, 0.35, "Línea continua: relación directa  ·  Línea punteada: relación indirecta (mediada por el sistema)",
        ha="center", fontsize=8, color=GRAY)
plt.savefig(SALIDA, bbox_inches="tight", facecolor="white")
print("Escrito:", SALIDA)
