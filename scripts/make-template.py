# 生成内置示例 Word 模板：public/templates/设备验收登记表.docx
import zipfile, sys
FONT = '<w:rFonts w:ascii="Helvetica" w:hAnsi="Helvetica" w:eastAsia="PingFang SC" w:cs="Helvetica"/>'
def run(t, b=False, sz=21):
    return f'<w:r><w:rPr>{FONT}{"<w:b/>" if b else ""}<w:sz w:val="{sz}"/></w:rPr><w:t xml:space="preserve">{t}</w:t></w:r>'
def para(inner, jc='left', after=80):
    return f'<w:p><w:pPr><w:spacing w:before="0" w:after="{after}"/><w:jc w:val="{jc}"/></w:pPr>{inner}</w:p>'
cols = [('序号', 700), ('设备编号', 1500), ('名称', 2700), ('型号', 1500), ('序列号', 2100), ('到货日期', 1500), ('质量文件', 2900), ('验收结论', 1900)]
loop = ['{#设备}{序号}', '{设备编号}', '{名称}', '{型号}', '{序列号}', '{到货日期}', '{质量文件}', '{验收结论}{/设备}']
borders = ''.join(f'<w:{s} w:val="single" w:sz="4" w:space="0" w:color="8A9096"/>' for s in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
def cell(w, text, b=False, shade=None):
    sh = f'<w:shd w:val="clear" w:color="auto" w:fill="{shade}"/>' if shade else ''
    return f'<w:tc><w:tcPr><w:tcW w:w="{w}" w:type="dxa"/>{sh}<w:vAlign w:val="center"/></w:tcPr>{para(run(text, b, 19), "left", 40)}</w:tc>'
tbl = f'<w:tbl><w:tblPr><w:tblW w:w="{sum(w for _, w in cols)}" w:type="dxa"/><w:tblBorders>{borders}</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>'
tbl += '<w:tblGrid>' + ''.join(f'<w:gridCol w:w="{w}"/>' for _, w in cols) + '</w:tblGrid>'
tbl += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + ''.join(cell(w, n, True, 'EEF0EE') for n, w in cols) + '</w:tr>'
tbl += '<w:tr>' + ''.join(cell(w, t) for (_, w), t in zip(cols, loop)) + '</w:tr></w:tbl>'
body = (
    para(run('设备验收登记表', True, 40), 'center', 200)
    + para(run('项目名称：', True) + run('{项目名}') + run('　　导出范围：', True) + run('{子项}'), 'left', 60)
    + para(run('导出日期：', True) + run('{导出日期}') + run('　　设备数：', True) + run('{设备数} 台') + run('　　其中已验收：', True) + run('{已验收数} 台'), 'left', 160)
    + tbl
    + para('', 'left', 200)
    + para(run('验收人签字：＿＿＿＿＿＿＿＿　　　　接收方签字：＿＿＿＿＿＿＿＿　　　　日期：＿＿＿＿＿＿＿＿'), 'left', 0)
    + para(run('本表由「智交付」平台按原始记录生成，序列号与日期照清单和签收记录填写。', False, 16), 'left', 0)
)
sect = '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr>'
doc = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body}{sect}</w:body></w:document>'
ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
out = sys.argv[1]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', ct)
    z.writestr('_rels/.rels', rels)
    z.writestr('word/document.xml', doc)
print('ok', out)
