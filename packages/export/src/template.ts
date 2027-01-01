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
  footer: folio, footer-descent: if s.margin >= 40 { 30% } else { 15% }, fill: rgb(s.background),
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
#let mono(body) = text(font: (s.codeFont, s.font), size: s.codeScale * 1em, dir: ltr,
  ligatures: false, features: ("calt": 0), body)
#let inlinecode(body) = box(baseline: (s.codeScale * 0.2 + 0.12) * 1em,
  inset: (x: 0.28em, y: 0.12em), radius: 0.25em, fill: rgb(s.codeBackground),
  text(top-edge: 0.8em, bottom-edge: -0.2em, mono(body)))
#let badge(color, is-rtl, body) = box(
  baseline: 0.39em, fill: rgb(color), radius: 1em, inset: (x: 0.4em, y: 0.23em),
  text(size: 0.8em, top-edge: 0.8em, bottom-edge: -0.2em, fill: white, dir: if is-rtl { rtl } else { ltr }, body))
#let symbol(kind, accent) = {
  if kind == "danger" {
    circle(radius: 0.48em, fill: accent, inset: 0pt, align(center + horizon, rect(width: 0.62em, height: 0.12em, fill: white)))
  } else if kind == "warning" {
    box(width: 1.05em, height: 1em, {
      place(top + left, polygon(stroke: 0.08em + rgb(s.ink), (0.52em, 0pt), (1.04em, 0.94em), (0pt, 0.94em)))
      place(center + horizon, dy: 0.12em, text(size: 0.65em, fill: rgb(s.ink), "!"))
    })
  } else if kind == "info" {
    text(dir: ltr, "i")
  }
}
#let panel(title, title-rtl, color, icon, tab, is-rtl, before, after, body) = {
  let accent = rgb(color)
  let edge = if tab { (top: 1.5pt + accent) } else if is-rtl { (right: 3pt + accent) } else { (left: 3pt + accent) }
  let shade = if tab { 94% } else if icon == "warning" { 88% } else { 90% }
  let y = if tab { 0.3em } else { 0.6em }
  let half = (m.component.lineHeight - 1) / 2
  block(width: 100%, above: m.component.before * unit, below: m.component.after * unit,
    inset: (x: if tab { 0.5em } else { 0.9em }, top: y + before * unit, bottom: y + after * unit),
    fill: accent.transparentize(shade), stroke: edge, radius: if tab { 0pt } else { 0.375em }, {
      if title != "" {
        block(width: 100%, sticky: true, below: 0.25em, {
          set text(dir: if title-rtl { rtl } else { ltr }, weight: "bold", fill: if tab { accent } else { rgb(s.ink) })
          set text(top-edge: (0.8 + half) * 1em, bottom-edge: -(0.2 + half) * 1em)
          set align(start)
          if icon == "info" { symbol(icon, accent); h(0.35em) }
          else if icon != "" { box(baseline: 0.18em, symbol(icon, accent)); h(0.3em) }
          title
        })
      }
      body
    })
}
#let callout(title, title-rtl, is-rtl, color, icon, body) = {
  let b = m.callout
  let accent = rgb(color)
  let edge = b.edge * unit + accent
  let rule = b.rule * unit + accent.transparentize(65%)
  let half = (b.lineHeight - 1) / 2
  block(width: 100%, above: b.before * unit, below: b.after * unit, inset: pad(b),
    radius: b.radius * unit, fill: accent.transparentize(92%),
    stroke: (rest: rule, left: if is-rtl { rule } else { edge }, right: if is-rtl { edge } else { rule }), {
      block(width: 100%, sticky: true, below: b.gap * unit, {
        set text(dir: if title-rtl { rtl } else { ltr }, weight: "bold", fill: accent)
        set text(top-edge: (0.8 + half) * 1em, bottom-edge: -(0.2 + half) * 1em)
        set par(leading: 0pt)
        set align(start)
        grid(columns: (1.05em, 1fr), column-gutter: 0.45em, align: (center + horizon, start),
          image(bytes(icon), format: "svg", width: 1.05em), title)
      })
      block(width: 100%, body)
    })
}
#let groupbox(title, body) = block(width: 100%, above: 1em, below: 0.4em,
  stroke: 0.75pt + rgb(s.ink).transparentize(75%), radius: 0.5em, inset: 0.5em, {
    if title != "" { block(sticky: true, below: 0.3em, text(size: 0.75em, fill: rgb(s.ink).transparentize(35%), title)) }
    body
  })
#let media-link(url) = if url != "" {
  block(above: 0.5em, link(url, mono(url)))
}
#let poster(title, title-rtl, url) = align(center, block(
  width: 100%, above: 1.15em, below: 0.5em, radius: 0.5em, fill: rgb("#111827"),
  inset: 1em, breakable: false, {
    show link: set text(fill: rgb("#c7e6ff"))
    set text(fill: white, dir: if title-rtl { rtl } else { ltr })
    block(below: 0.6em, polygon(fill: white, (0pt, 0pt), (1.5em, 0.9em), (0pt, 1.8em)))
    if title != "" { strong(title) }
    media-link(url)
  }))
#let figurebox(caption, caption-rtl, url, media, body) = block(width: 100%, above: 1em, below: 0.6em,
  inset: 0.5em, radius: 0.5em, stroke: (thickness: 0.75pt, paint: rgb(s.ink).transparentize(70%), dash: "dashed"), {
    if media == [] { align(center, media-link(url)) } else { align(center, media) }
    body
    if caption != "" {
      align(center, text(size: 0.85em, dir: if caption-rtl { rtl } else { ltr }, fill: rgb(s.ink).transparentize(25%), caption))
    }
  })
#let tokens = json("tokens.json")
#let codeblock(runs) = {
  let body = {
    for run in runs {
      let token = tokens.at(run.token, default: none)
      if token == none {
        text(run.text)
      } else {
        let part = text(fill: if token.color == none { rgb(s.ink) } else { rgb(token.color) },
          style: if token.italic { "italic" } else { "normal" },
          weight: if token.bold { "bold" } else { "regular" }, run.text)
        if token.underline { underline(part) } else { part }
      }
    }
  }
  let leading = (m.code.lineHeight - 1) * s.codeScale * unit
  set par(leading: leading)
  set align(left)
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
#let marker-color = rgb(m.markerColor)
#let bullet(depth) = {
  let kind = m.markers.at(calc.min(depth, m.markers.len() - 1))
  box(width: 0.85em, height: s.lineHeight * 1em, place(center + horizon, {
    if kind == "square" { square(size: 0.3em, fill: marker-color) }
    else if kind == "circle" { circle(radius: 0.16em, stroke: 0.06em + marker-color) }
    else if kind != "none" { circle(radius: 0.16em, fill: marker-color) }
  }))
}
#let taskmark(checked) = box(width: 0.9em, height: s.lineHeight * 1em, place(center + horizon, {
  let paint = if checked { rgb(s.accent) } else { marker-color }
  square(size: 0.85em, radius: 0.1em, stroke: 0.06em + paint, fill: if checked { paint }, inset: 0pt, {
    if checked { place(top + left, line(start: (0.14em,0.43em), end: (0.36em,0.65em), stroke: 0.1em + white)); place(top + left, line(start: (0.36em,0.65em), end: (0.72em,0.2em), stroke: 0.1em + white)) }
  })
}))
#let listrow(rtl-item, marker, digits, body) = {
  let marker-width = calc.max((m.indentation - 0.4) * 1em, (digits * 0.7 + 0.35) * 1em)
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
#set footnote.entry(separator: line(length: 100%, stroke: 0.6pt + rgb(s.ink).transparentize(70%)), gap: 0.65em)
#show footnote.entry: it => {
  let is-rtl = str(it.note.label).contains("note-rtl-")
  set text(dir: if is-rtl { rtl } else { ltr })
  set align(start)
  set par(leading: 0.6em)
  it
}
#let cite-note(id, occurrence, is-rtl, body) = context {
  let seen = state("note-" + str(id), (page: 0, name: ""))
  let previous = seen.get()
  let page = here().page()
  if previous.page == page {
    footnote(label(previous.name), numbering: n => id)
  } else {
    let name = (if is-rtl { "note-rtl-" } else { "note-ltr-" }) + str(occurrence)
    seen.update((page: page, name: name))
    [#footnote(numbering: n => id, [#h(0.28em)#body])#label(name)]
  }
}
#context metadata(counter(page).final().first())
`;
