// Document text enters the compiler as JSON. Only trusted layout instructions are Typst code.
export const template = `
#let s = json("style.json")
#let d = json("text.json")
#let numbers = json("numbers.json")
#let border(b) = if b.kind != "none" {
  (paint: rgb(b.color), thickness: b.width * 1pt, dash: if b.kind == "solid" { none } else { b.kind })
}
#let folio = context {
  let n = counter(page).get().first()
  let pos = (left: left, center: center, right: right, outside: if calc.odd(n) { right } else { left })
  let value = numbers.at(n - 1, default: "")
  if value != "" {
    set text(dir: if s.pageNumbers.language == "persian" and s.pageNumbers.format == "full" { rtl } else { ltr })
    align(pos.at(s.pageNumbers.align), text(size: 9pt, fill: rgb(s.ink), value))
  }
}
#set text(font: (s.latinFont, s.font), size: s.size * 1pt, fill: rgb(s.ink))
#set page(paper: s.paper, flipped: s.landscape, margin: s.margin * 1pt,
  footer: folio, footer-descent: 15%, fill: rgb(s.background),
  background: if s.frame.kind != "none" {
    let reduction = (2 * s.frame.margin + s.frame.width) * 1pt
    layout(size => rect(width: size.width - reduction, height: size.height - reduction, stroke: border(s.frame)))
  })
#let m = s.layout
#let unit = s.size * 1pt
#let pad(b, leading: 0pt) = (
  top: b.top * unit + leading / 2,
  bottom: b.bottom * unit + leading / 2,
  left: b.left * unit, right: b.right * unit,
)
#set text(top-edge: 0.8em, bottom-edge: -0.2em)
#set par(leading: (s.lineHeight - 1) * unit, spacing: 0pt)
#set block(spacing: 0pt)
#let section(b, body, leading: 0pt, fill: none, stick: false, stroke: none) = block(
  width: 100%, above: b.before * unit, below: b.after * unit, inset: pad(b, leading: leading),
  fill: fill, sticky: stick, breakable: not stick, stroke: stroke, body)
#let prose(body) = {
  let half = (m.paragraph.lineHeight - 1) / 2
  set text(top-edge: (0.8 + half) * 1em, bottom-edge: -(0.2 + half) * 1em)
  set par(leading: 0pt)
  section(m.paragraph, body)
}
#show heading: it => {
  let b = m.headings.at(it.level - 1)
  b.bottom += b.rule
  let size = if it.level == 1 { s.headingScale } else { b.scale }
  let leading = size * (b.lineHeight - 1) * unit
  let rule = if b.rule > 0 { (bottom: b.rule * unit + rgb(b.ruleColor)) }
  set text(size: size * unit, fill: rgb(s.heading), weight: "bold")
  set par(leading: leading)
  section(b, it.body, leading: leading, stick: true, stroke: rule)
}
#show link: set text(fill: rgb(s.accent))
#let mono(body) = text(font: (s.codeFont, s.font), size: s.codeScale * 1em, dir: ltr, body)
#let codeblock(body) = {
  let leading = (m.code.lineHeight - 1) * s.codeScale * unit
  set par(leading: leading)
  section(m.code, mono(body), fill: rgb(s.codeBackground), leading: leading)
}
#let gridtable(n, head, ..cells) = {
  let b = m.cell
  let leading = (b.lineHeight - 1) * b.scale * unit
  set text(size: b.scale * unit)
  set par(leading: leading)
  section(m.table, table(columns: (1fr,) * n,
    inset: (x, y) => pad(if head and y == 0 { m.header } else { b }, leading: leading),
    stroke: border(s.grid),
    fill: (x,y) => if head and y == 0 { rgb(s.tint) } else if s.stripes and calc.even(y) { rgb(s.tint).transparentize(55%) },
    ..cells))
}
#let listrow(rtl-item, marker, digits, body) = {
  let marker-width = calc.max(1.35em, (digits * 0.7 + 0.35) * 1em)
  let half = (s.lineHeight - 1) / 2
  set text(dir: if rtl-item { rtl } else { ltr }, top-edge: (0.8 + half) * 1em, bottom-edge: -(0.2 + half) * 1em)
  set align(start)
  set par(leading: 0pt)
  block(above: m.item.before * unit, below: 0pt, width: 100%, grid(
    columns: (marker-width, 1fr, marker-width),
    column-gutter: 0.4em,
    align: (end, start, start),
    marker, body, [],
  ))
}
#context metadata(counter(page).final().first())
`;
