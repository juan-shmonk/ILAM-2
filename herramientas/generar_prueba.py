"""Genera un .docx de prueba con la plantilla y los datos ficticios de un formato.

Uso: python herramientas/generar_prueba.py formatos/01_hoja_de_datos salida.docx
"""
import json
import sys
from pathlib import Path

from docxtpl import DocxTemplate


def main(carpeta: Path, salida: Path) -> None:
    datos = json.loads((carpeta / "datos_prueba.json").read_text(encoding="utf-8"))
    plantilla = DocxTemplate(carpeta / "plantilla.docx")
    # autoescape evita que un carácter como "&" corrompa el documento.
    plantilla.render(datos, autoescape=True)
    plantilla.save(salida)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
