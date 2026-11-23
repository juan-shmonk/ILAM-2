"""Crea las plantillas .docx a partir de los formatos originales de la raíz del proyecto.

Sustituye los números de referencia "(n)" por marcas {{...}} y los espacios de relleno
por tabuladores, para que un dato largo no desacomode el resto de la línea.
Requiere lxml. Uso: python herramientas/crear_plantillas.py
"""
import copy
import glob
import re
import zipfile
from pathlib import Path

from lxml import etree

RAIZ = Path(__file__).resolve().parent.parent
WNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
W = "{%s}" % WNS
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"
# Elementos de w:pPr que deben ir después de w:tabs según el esquema de Word.
DESPUES_DE_TABS = {W + n for n in (
    "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct", "topLinePunct", "autoSpaceDE",
    "autoSpaceDN", "bidi", "adjustRightInd", "snapToGrid", "spacing", "ind", "contextualSpacing",
    "mirrorIndents", "suppressOverlap", "jc", "textDirection", "textAlignment", "textboxTightWrap",
    "outlineLvl", "divId", "cnfStyle", "rPr", "sectPr", "pPrChange")}


def corridas_de_texto(p):
    return [r for r in p.findall(W + "r") if r.find(W + "t") is not None or r.find(W + "tab") is not None or r.find(W + "br") is not None]


def texto(p):
    salida = ""
    for r in corridas_de_texto(p):
        for c in r:
            if c.tag == W + "t":
                salida += c.text or ""
            elif c.tag == W + "tab":
                salida += "\t"
            elif c.tag == W + "br":
                salida += "\n"
    return salida


def poner_texto(p, nuevo, tabs=None):
    """Reemplaza el texto del párrafo conservando el formato de su primera corrida."""
    corridas = corridas_de_texto(p)
    assert corridas, etree.tostring(p)[:200]
    primera = corridas[0]
    for r in corridas[1:]:
        p.remove(r)
    for c in list(primera):
        if c.tag != W + "rPr":
            primera.remove(c)
    for parte in re.split(r"(\t|\n)", nuevo):
        if parte == "\t":
            etree.SubElement(primera, W + "tab")
        elif parte == "\n":
            etree.SubElement(primera, W + "br")
        elif parte:
            t = etree.SubElement(primera, W + "t")
            t.text = parte
            t.set(XML_SPACE, "preserve")
    if tabs:
        poner_tabs(p, tabs)


def poner_tabs(p, posiciones):
    ppr = p.find(W + "pPr")
    if ppr is None:
        ppr = etree.Element(W + "pPr")
        p.insert(0, ppr)
    anterior = ppr.find(W + "tabs")
    if anterior is not None:
        ppr.remove(anterior)
    tabs = etree.Element(W + "tabs")
    for pos in posiciones:
        etree.SubElement(tabs, W + "tab", {W + "val": "left", W + "pos": str(pos)})
    indice = next((i for i, c in enumerate(ppr) if c.tag in DESPUES_DE_TABS), len(ppr))
    ppr.insert(indice, tabs)


def sustituir(p, patron, reemplazo):
    actual = texto(p)
    nuevo, n = re.subn(patron, lambda _: reemplazo, actual)
    assert n, (patron, actual)
    poner_texto(p, nuevo)


def casilla(p, marca, tabs=None):
    """Llena el último paréntesis vacío del párrafo: ADMINISTRATIVAS ( ) -> ({{marca}})."""
    actual = texto(p)
    coincidencias = list(re.finditer(r"\(\s*\)", actual))
    assert coincidencias, actual
    m = coincidencias[-1]
    poner_texto(p, actual[:m.start()] + "({{" + marca + "}})" + actual[m.end():], tabs)


def valor_en_celda(celda, marca):
    p = celda.find(W + "p")
    r = etree.SubElement(p, W + "r")
    rpr = etree.SubElement(r, W + "rPr")
    etree.SubElement(rpr, W + "rFonts", {W + a: "Arial" for a in ("ascii", "hAnsi", "cs", "eastAsia")})
    etree.SubElement(rpr, W + "sz", {W + "val": "16"})
    etree.SubElement(r, W + "t").text = "{{" + marca + "}}"


def caja(contenido, marca, tamano="16"):
    """Escribe una marca dentro de un cuadro de texto, sin importar lo que tenía."""
    for t in list(contenido.iter(W + "t")):
        t.getparent().getparent().remove(t.getparent())
    p = contenido.find(W + "p")
    r = etree.SubElement(p, W + "r")
    rpr = etree.SubElement(r, W + "rPr")
    etree.SubElement(rpr, W + "rFonts", {W + a: "Arial" for a in ("ascii", "hAnsi", "cs", "eastAsia")})
    etree.SubElement(rpr, W + "sz", {W + "val": tamano})
    etree.SubElement(r, W + "t").text = "{{" + marca + "}}"


def fila_minima(p, altura, root):
    """Pasa el párrafo a una fila de altura mínima que reemplaza los renglones vacíos siguientes:
    con texto corto lo de abajo no se mueve; con texto largo, la fila crece."""
    cuerpo = p.getparent()
    hermanos = list(cuerpo)
    i = hermanos.index(p) + 1
    vacios = []
    while hermanos[i].tag == W + "p" and not "".join(hermanos[i].itertext()).strip():
        vacios.append(hermanos[i])
        i += 1
    if hermanos[i].tag == W + "tbl":
        vacios.pop()  # Dos tablas seguidas se fusionarían: se deja un párrafo entre ellas.
    for v in vacios:
        cuerpo.remove(v)
    seccion = root.find(f".//{W}sectPr")
    margen = seccion.find(W + "pgMar")
    ancho = int(seccion.find(W + "pgSz").get(W + "w")) - int(margen.get(W + "left")) - int(margen.get(W + "right"))
    tabla = etree.fromstring(
        f'<w:tbl xmlns:w="{WNS}"><w:tblPr><w:tblW w:w="{ancho}" w:type="dxa"/>'
        '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>'
        f'<w:tblGrid><w:gridCol w:w="{ancho}"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:val="{altura}" w:hRule="atLeast"/></w:trPr>'
        f'<w:tc><w:tcPr><w:tcW w:w="{ancho}" w:type="dxa"/></w:tcPr></w:tc></w:tr></w:tbl>')
    indice = list(cuerpo).index(p)
    cuerpo.remove(p)
    tabla.find(f".//{W}tc").append(p)
    cuerpo.insert(indice, tabla)


def quitar_vacios_finales(root):
    """Los renglones vacíos al final del original crean una segunda página en blanco."""
    cuerpo = root.find(W + "body")
    while True:
        hijos = [h for h in cuerpo if h.tag != W + "sectPr"]
        ultimo = hijos[-1]
        if ultimo.tag != W + "p" or len(hijos) < 2 or hijos[-2].tag == W + "tbl":
            return
        if ultimo.find(W + "r") is not None or ultimo.find(f"{W}pPr/{W}sectPr") is not None:
            return
        cuerpo.remove(ultimo)


def tamano_y_alineacion(p, medios_puntos):
    """Ajusta el renglón a un tamaño menor, alineado a la izquierda, para que quepa en una línea."""
    for r in corridas_de_texto(p):
        rpr = r.find(W + "rPr")
        if rpr is None:
            rpr = etree.Element(W + "rPr")
            r.insert(0, rpr)
        for vieja in rpr.findall(W + "sz") + rpr.findall(W + "szCs"):
            rpr.remove(vieja)
        sz = etree.Element(W + "sz", {W + "val": medios_puntos})
        anterior = next((i for i, c in enumerate(rpr) if c.tag.split("}")[1] in ("highlight", "u", "effect", "bdr", "shd", "fitText", "vertAlign", "rtl", "cs", "em", "lang", "eastAsianLayout", "specVanish", "oMath")), len(rpr))
        rpr.insert(anterior, sz)
    ppr = p.find(W + "pPr")
    jc = ppr.find(W + "jc") if ppr is not None else None
    if jc is not None:
        jc.set(W + "val", "left")


def parrafo_final_minimo(root):
    """Word exige un párrafo tras la última tabla; se reduce para que no cree otra página."""
    ultimo = [h for h in root.find(W + "body") if h.tag != W + "sectPr"][-1]
    ppr = ultimo.find(W + "pPr")
    if ppr is None:
        ppr = etree.Element(W + "pPr")
        ultimo.insert(0, ppr)
    for c in list(ppr):
        ppr.remove(c)
    etree.SubElement(ppr, W + "spacing", {W + "before": "0", W + "after": "0", W + "line": "20", W + "lineRule": "exact"})
    etree.SubElement(etree.SubElement(ppr, W + "rPr"), W + "sz", {W + "val": "2"})


def solicitud(ps, root):
    sustituir(ps[11], r"^\s*Nombre completo \(1\)\s*$", "Nombre completo: {{alumno.nombre_completo}}")
    poner_texto(ps[13], "Sexo: {{alumno.sexo_texto}}\tTeléfono: {{alumno.telefono}}\tDomicilio: {{alumno.domicilio}}", [1700, 4000])
    poner_texto(ps[17], "No. de Control: {{alumno.numero_control}}\tCarrera: {{alumno.carrera}}", [3990])
    poner_texto(ps[19], "Periodo: {{servicio.periodo}}\tSemestre: {{servicio.semestre}}", [6100])
    sustituir(ps[22], r"\(9\)", "{{dependencia.nombre}}")
    sustituir(ps[24], r"\(10\)", "{{dependencia.representante_legal}}")
    sustituir(ps[25], r"\(11\)", "{{dependencia.representante_legal_puesto}}")
    sustituir(ps[27], r"\(12\)", "{{programa.nombre}}")
    poner_texto(ps[29], "Modalidad: {{servicio.modalidad}}\tFecha de Inicio: {{servicio.fecha_inicio}}\tFecha de Terminación: {{servicio.fecha_terminacion}}", [3500, 6350])
    sustituir(ps[31], r"\(16\)", "{{servicio.actividades_lista}}")
    sustituir(ps[38], r"\s*\(17\)", "")
    for i, n in enumerate(range(40, 49), 1):
        sustituir(ps[n], r"^\( \)", "({{servicio.tp_%d}})" % i)
    poner_texto(ps[52], "ACEPTADO: SI ({{revision.si}});  NO ({{revision.no}})   MOTIVO: {{revision.motivo}}")
    sustituir(ps[54], r"\(20\)", "{{revision.observaciones}}")
    fila_minima(ps[31], 1100, root)
    quitar_vacios_finales(root)


def carta_asignacion(ps, root):
    sustituir(ps[5], r"\(1\)", " {{alumno.nombre_completo}}")
    poner_texto(ps[7], "EDAD: {{alumno.edad}}\tSEXO:\tF ({{alumno.sexo_f}})     M ({{alumno.sexo_m}})", [2400, 4380])
    poner_texto(ps[9], "DIRECCION: {{alumno.domicilio}}\tTEL: {{alumno.telefono}}", [6900])
    poner_texto(ps[14], "CARRERA: {{alumno.carrera}}\tSEMESTRE: {{servicio.semestre}}", [5680])
    poner_texto(ps[15], "No. DE CONTROL: {{alumno.numero_control}}\tNo. DE CREDITOS CUBIERTOS: {{servicio.creditos}}", [4300])
    sustituir(ps[21], r"\(10\)", " {{programa.nombre}}")
    sustituir(ps[23], r"\s+\(11\)", " {{programa.objetivo}}")
    sustituir(ps[26], r"\s*\(12\)", "")
    for i, n in enumerate(range(28, 34), 1):
        sustituir(ps[n], r"\.-", ".- {{servicio.actividad_%d}}" % i)
        tamano_y_alineacion(ps[n], "16")
    sustituir(ps[34], r"\s*\(13\)", "")
    for i, n in enumerate(range(36, 41), 1):
        casilla(ps[n], "servicio.ta_%d" % i)
    sustituir(ps[41], r"OTRAS:", "OTRAS: {{servicio.ta_otras}}")
    sustituir(ps[42], r"\(14\)", "")
    poner_texto(ps[43], re.sub(r"\(\s*\)(.*)\(\s*\)", "({{servicio.dentro_si}})\\1({{servicio.dentro_no}})", texto(ps[43])))
    sustituir(ps[45], r"\(15\)", "{{servicio.lugar}}")
    sustituir(ps[51], r"\(16\)", " {{responsable.nombre}}")
    sustituir(ps[53], r"\(17\)", "{{servicio.titular_oficina}}")
    sustituir(ps[55], r"\(18\)", "{{servicio.fecha_carta}}")
    # Renglones vacíos que dejaban sin espacio a un domicilio de dos líneas.
    for n in (49, 50):
        ps[n].getparent().remove(ps[n])


def tarjeta_control(ps, root):
    poner_texto(ps[6], "NOMBRE: {{alumno.nombre_completo}}\tEDAD: {{alumno.edad}}\tSEXO: M ({{alumno.sexo_mujer}})   H ({{alumno.sexo_hombre}})", [6000, 7900])
    poner_texto(ps[7], "DOMICILIO: {{alumno.domicilio}}\nTEL: {{alumno.telefono}}\tCARRERA: {{alumno.carrera}}", [4220])
    tamano_y_alineacion(ps[7], "18")
    poner_texto(ps[13], "No. DE CONTROL: {{alumno.numero_control}}\tCRÉDITOS APROBADOS:", [5130])
    # Las casillas de periodo flotan en posición fija: el texto no debe recorrerse.
    sustituir(ps[20], r"\(8\)", "    ")
    sustituir(ps[26], r"\s*\(9\)", "")
    sustituir(ps[28], r"\(10\)", "")
    sustituir(ps[29], r"\s*\(11\)", "")
    sustituir(ps[31], r"\(12\)", "")
    sustituir(ps[33], r"\s*\(13\)", "")
    cajas = list(root.iter(W + "txbxContent"))
    for i, marca, tamano in ((0, "servicio.creditos", "18"), (1, "servicio.creditos", "18"),
                             (2, "servicio.periodo_ad", "14"), (3, "servicio.periodo_ad", "14"),
                             (4, "servicio.periodo_ej", "14"), (5, "servicio.periodo_ej", "14"),
                             (6, "servicio.exp_1", "20"), (8, "servicio.exp_2", "20"),
                             (9, "servicio.exp_3", "20"), (7, "servicio.exp_4", "20")):
        caja(cajas[i], marca, tamano)
    tabla = next(a for a in ps[26].iterancestors() if a.tag == W + "tbl")
    celdas = tabla.findall(W + "tr")[1].findall(W + "tc")
    marcas = ("servicio.fecha_inicio", "servicio.fecha_terminacion", "programa.nombre", "dependencia.nombre", "servicio.horas")
    for celda, marca in zip(celdas, marcas):
        valor_en_celda(celda, marca)
    sustituir(ps[111], r"\(15\)\s*", "{{servicio.obs_tarjeta}}")
    sustituir(ps[59], r"\s*\(14\)", "")
    quitar_vacios_finales(root)
    parrafo_final_minimo(root)
    # Renglón vacío que dejaba sin espacio a un domicilio de dos líneas.
    # El de antes de "CONTROL DE EXPEDIENTE" no se quita: sostiene la tabla flotante.
    ps[1].getparent().remove(ps[1])


def carta_compromiso(ps, root):
    poner_texto(ps[9], "NOMBRE: {{alumno.nombre_completo}}\tNo. DE CONTROL: {{alumno.numero_control}}", [6200])
    poner_texto(ps[11], "DOMICILIO: {{alumno.domicilio}}\tTEL: {{alumno.telefono}}", [6200])
    poner_texto(ps[13], "CARRERA: {{alumno.carrera}}\tSEMESTRE: {{servicio.semestre}}", [6200])
    sustituir(ps[15], r"\(7\)", "{{dependencia.nombre}}")
    sustituir(ps[17], r"\(8\)", "{{dependencia.domicilio}}")
    sustituir(ps[21], r"\(9\)", "{{responsable.nombre}}")
    poner_texto(ps[25], "FECHA DE INICIO: {{servicio.fecha_inicio}}\tFECHA DE TERMINACIÓN: {{servicio.fecha_terminacion}}", [3820])
    poner_texto(ps[29], "En la ciudad de: {{servicio.ciudad_compromiso}}\tdel día {{servicio.comp_dia}}\tdel mes {{servicio.comp_mes}}", [4300, 6000])
    sustituir(ps[31], r"de\s*$", "de {{servicio.comp_anio}}")
    sustituir(ps[36], r"\s*\(14\)", "")
    quitar_vacios_finales(root)


def plan_trabajo(ps, root):
    poner_texto(ps[8], "Nombre:\t{{alumno.apellido_paterno}}\t{{alumno.apellido_materno}}\t{{alumno.nombres}}", [2150, 5030, 7900])
    poner_texto(ps[11], "Carrera: {{alumno.carrera}}\tNo de Control: {{alumno.numero_control}}", [5750])
    poner_texto(ps[14], "Del día: {{servicio.ini_dia}}\tmes {{servicio.ini_mes}}\taño {{servicio.ini_anio}}\tal día: {{servicio.fin_dia}}\tmes {{servicio.fin_mes}}\taño {{servicio.fin_anio}}", [1480, 3130, 4470, 5680, 7560])
    sustituir(ps[16], r"\(5\)", " {{dependencia.nombre}}")
    sustituir(ps[18], r"\(6\)", " {{programa.nombre}}")
    sustituir(ps[20], r"\(7\)", "{{servicio.plan_trabajo}}")
    sustituir(ps[42], r"\(8\)", "{{responsable.nombre}}, {{responsable.puesto}}")
    sustituir(ps[56], r"\(9\)", "")
    sustituir(ps[60], r"\(10\)", "")
    poner_texto(ps[68], "___________________________")
    fila_minima(ps[20], 3150, root)


FORMATOS = (
    ("ITC-VI-PO-002-02*.docx", "02_solicitud_servicio_social", solicitud),
    ("ITC-VI-PO-002-03*.docx", "03_carta_asignacion", carta_asignacion),
    ("ITC-VI-PO-002-04*.docx", "04_tarjeta_control", tarjeta_control),
    ("ITC-VI-PO-002-05*.docx", "05_carta_compromiso", carta_compromiso),
    ("ITC-VI-PO-002-07*.docx", "07_plan_trabajo", plan_trabajo),
)


def main():
    for patron, carpeta, construir in FORMATOS:
        origen = next(Path(f) for f in glob.glob(str(RAIZ / patron)) if not Path(f).name.startswith("~"))
        destino = RAIZ / "formatos" / carpeta
        destino.mkdir(parents=True, exist_ok=True)
        z = zipfile.ZipFile(origen)
        root = etree.fromstring(z.read("word/document.xml"))
        construir(list(root.iter(W + "p")), root)
        xml = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
        with zipfile.ZipFile(destino / "plantilla.docx", "w", zipfile.ZIP_DEFLATED) as salida:
            for it in z.infolist():
                salida.writestr(it, xml if it.filename == "word/document.xml" else z.read(it.filename))
        print(carpeta, "marcas:", len(re.findall(rb"\{\{", xml)))


if __name__ == "__main__":
    main()
