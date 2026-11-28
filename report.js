// מנוע הדוח: בונה מסמך Word במבנה הדוח הקיים של היועץ.
// רץ בדפדפן (window.docx) וגם ב-Node לבדיקות (module.exports).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.buildReport = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  const FONT = 'Arial';
  const PAGE_W = 11906, MARGIN = 567; // A4 לאורך, שוליים 1 ס"מ
  const USABLE = PAGE_W - 2 * MARGIN;  // 10772 DXA

  function build(docx, input) {
    const {
      Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType,
      Header, Footer, PageNumber, ImageRun, BorderStyle, VerticalAlign, HeadingLevel, TableLayoutType, PageBreak
    } = docx;

    // ---------- עזרים ----------
    const run = (text, opts = {}) => new TextRun(Object.assign({ text, rightToLeft: true, font: FONT, size: 22 }, opts));
    const para = (text, opts = {}) => {
      const { runOpts, ...pOpts } = opts;
      const lines = String(text == null ? '' : text).split('\n');
      const children = [];
      lines.forEach((l, i) => { if (i) children.push(new TextRun({ break: 1 })); children.push(run(l, runOpts || {})); });
      return new Paragraph(Object.assign({ bidirectional: true, alignment: AlignmentType.START, spacing: { after: 60 }, children }, pOpts));
    };
    const empty = () => new Paragraph({ bidirectional: true, children: [] });
    const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const noBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder, insideHorizontal: noBorder, insideVertical: noBorder };
    const thin = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
    const cellBorders = { top: thin, bottom: thin, left: thin, right: thin };
    const cell = (children, width, opts = {}) => new TableCell(Object.assign({
      children: Array.isArray(children) ? children : [children],
      width: { size: width, type: WidthType.DXA },
      borders: cellBorders, verticalAlign: VerticalAlign.TOP,
      margins: { top: 40, bottom: 40, left: 60, right: 60 }
    }, opts));
    const table = (rows, widths, opts = {}) => new Table(Object.assign({
      rows, visuallyRightToLeft: true, layout: TableLayoutType.FIXED,
      width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths
    }, opts));
    const img = (photo, maxW, maxH) => {
      const ratio = Math.min(maxW / photo.width, maxH / photo.height);
      return new ImageRun({ type: photo.type || 'jpg', data: photo.data,
        transformation: { width: Math.round(photo.width * ratio), height: Math.round(photo.height * ratio) } });
    };

    const inst = input.institution || {}, insp = input.inspection || {}, cons = input.consultant || {};
    const instLine = [inst.name, inst.stage, inst.network].filter(Boolean).join(' – ');

    // ---------- כותרת עליונה בכל עמוד ----------
    const headerCells = [];
    const logoW = cons.logo ? 1800 : 0;
    const textW = USABLE - logoW;
    headerCells.push(cell([
      para(instLine, { runOpts: { bold: true, size: 24 }, spacing: { after: 0 } }),
      para(`כתובת: ${inst.address || ''}${inst.symbol ? '   |   סמל מוסד: ' + inst.symbol : ''}`, { runOpts: { size: 20 }, spacing: { after: 0 } }),
      new Paragraph({ bidirectional: true, alignment: AlignmentType.START, spacing: { after: 0 }, children: [
        run(`תאריך המבדק: ${insp.date || ''}`, { size: 20 }),
        run('      עמוד ', { size: 20 }),
        new TextRun({ children: [PageNumber.CURRENT], rightToLeft: true, font: FONT, size: 20 }),
        run(' מתוך ', { size: 20 }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], rightToLeft: true, font: FONT, size: 20 })
      ] })
    ], textW, { borders: noBorders }));
    if (cons.logo) {
      headerCells.push(cell([new Paragraph({ alignment: AlignmentType.CENTER, children: [img(cons.logo, 110, 60)] })], logoW, { borders: noBorders }));
    }
    const header = new Header({ children: [
      para('ב"ה', { alignment: AlignmentType.CENTER, runOpts: { size: 18 }, spacing: { after: 0 } }),
      table([new TableRow({ children: headerCells })], cons.logo ? [textW, logoW] : [textW], { borders: noBorders }),
      new Paragraph({ bidirectional: true, spacing: { after: 120 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 1 } }, children: [] })
    ] });
    const footer = new Footer({ children: [
      para([cons.business, cons.name && `${cons.name}${cons.license ? ' מ.ר ' + cons.license : ''}`, cons.phone, cons.email].filter(Boolean).join('   |   '),
        { alignment: AlignmentType.CENTER, runOpts: { size: 16, color: '555555' } })
    ] });

    // ---------- פתיחה והקדמה ----------
    const body = [];
    body.push(para(instLine, { alignment: AlignmentType.CENTER, runOpts: { bold: true, size: 28 } }));
    body.push(para('מבדק בטיחות מוסדות חינוך', { alignment: AlignmentType.CENTER, runOpts: { bold: true, size: 32, underline: {} }, spacing: { after: 160 } }));
    const half = Math.floor(USABLE / 2);
    body.push(table([new TableRow({ children: [
      cell(para(`מלווה מטעם המוסד: ${insp.escort || ''}${insp.escort ? '. ניתן למלווה הסבר על מהות הליקוי/המפגע.' : ''}`), half),
      cell(para(`עורך המבדק: ${cons.name || ''}${cons.license ? ' מ.ר ' + cons.license : ''}.`), USABLE - half)
    ] })], [half, USABLE - half]));
    body.push(empty());

    const intro = input.intro || {};
    if (intro.title) body.push(para(intro.title, { runOpts: { bold: true, size: 24, underline: {} } }));
    body.push(para('כללי', { runOpts: { bold: true, underline: {} } }));
    (intro.general || []).forEach(t => body.push(para(t)));
    (intro.priorities || []).forEach(t => {
      const m = t.match(/^(קדימות \d:)(.*)$/s);
      body.push(m ? new Paragraph({ bidirectional: true, alignment: AlignmentType.START, spacing: { after: 60 }, children: [run(m[1], { bold: true }), run(m[2])] }) : para(t));
    });
    body.push(para('מסמך זה מהווה תוספת וחלק בלתי נפרד ממבדק הבטיחות:', { runOpts: { bold: true } }));
    if (intro.directivesTitle) body.push(para(intro.directivesTitle, { runOpts: { bold: true, underline: {} } }));
    (intro.directives || []).forEach(t => body.push(para(t)));
    if (intro.notesTitle) body.push(para(intro.notesTitle, { runOpts: { bold: true, underline: {} } }));
    (intro.notes || []).forEach(t => body.push(para(t)));

    // אישורים שאינם קבועים, אם נבחרו
    if (input.approvals && input.approvals.length) {
      body.push(para('אישורים נדרשים להצגה:', { runOpts: { bold: true, underline: {} }, spacing: { before: 120 } }));
      const w = [500, 4800, 2700, 2772];
      const rows = [new TableRow({ tableHeader: true, children: ['מס\'', 'תחום הבדיקה', 'תדירות', 'הגוף הבודק והמאשר'].map((h, i) => cell(para(h, { runOpts: { bold: true, size: 20 } }), w[i], { shading: { fill: 'E7E6E6' } })) })];
      input.approvals.forEach((a, i) => rows.push(new TableRow({ children: [
        cell(para(String(i + 1), { runOpts: { size: 20 } }), w[0]), cell(para(a.area, { runOpts: { size: 20 } }), w[1]),
        cell(para(a.freq, { runOpts: { size: 20 } }), w[2]), cell(para(a.body, { runOpts: { size: 20 } }), w[3])
      ] })));
      body.push(table(rows, w));
    }

    // ---------- טבלאות ממצאים ----------
    // עמודות (לפי גרסת ירושלים בלי "תחום", ובתוספת "אישור ביצוע")
    const W = [560, 1000, 3300, 4300, USABLE - (560 + 1000 + 3300 + 4300)];
    const HEAD = ['מס\'', 'סעיף', 'הנחיית חוזר מנכ"ל', 'המפגע ומיקומו', 'אישור ביצוע'];
    const headRow = () => new TableRow({ tableHeader: true, cantSplit: true, children: HEAD.map((h, i) =>
      cell(para(h, { alignment: AlignmentType.CENTER, runOpts: { bold: true, size: 20 } }), W[i], { shading: { fill: 'D9D9D9' }, verticalAlign: VerticalAlign.CENTER })) });

    const photoIndex = []; // {serial, groupTitle, photo}
    (input.groups || []).forEach(g => {
      if (!g.rows || !g.rows.length) return;
      body.push(para(g.title, { runOpts: { bold: true, size: 26, underline: {} }, spacing: { before: 200, after: 80 }, keepNext: true }));
      const rows = [headRow()];
      g.rows.forEach((r, i) => {
        const serial = i + 1;
        const hazard = [r.text || ''].concat(r.locations && r.locations.length ? ['מיקום: ' + r.locations.join(', ')] : []).join('\n');
        const cellChildren = [];
        (r.text || '').split('\n').forEach(l => cellChildren.push(para(l, { runOpts: { size: 20 }, spacing: { after: 20 } })));
        if (r.locations && r.locations.length) cellChildren.push(new Paragraph({ bidirectional: true, alignment: AlignmentType.START, spacing: { after: 20 }, children: [run('מיקום: ', { bold: true, size: 20 }), run(r.locations.join(', '), { size: 20 })] }));
        if (r.photos && r.photos.length) cellChildren.push(para(`(תמונה ${serial})`, { runOpts: { size: 16, italics: true, color: '555555' }, spacing: { after: 0 } }));
        rows.push(new TableRow({ cantSplit: true, children: [
          cell(para(String(serial), { alignment: AlignmentType.CENTER, runOpts: { size: 20, bold: true } }), W[0]),
          cell(para(r.clauseNum || '', { alignment: AlignmentType.CENTER, runOpts: { size: 20 } }), W[1]),
          cell(para(r.directive || '', { runOpts: { size: 18 } }), W[2]),
          cell(cellChildren, W[3]),
          cell(para('', { runOpts: { size: 20 } }), W[4])
        ] }));
        (r.photos || []).forEach(p => photoIndex.push({ serial, group: g, photo: p }));
      });
      body.push(table(rows, W));
    });

    // ---------- דף הצהרה וחתימה ----------
    const decl = input.declaration || {};
    body.push(para(decl.title || 'הצהרה', { runOpts: { bold: true, size: 26, underline: {} }, spacing: { before: 400, after: 120 }, keepNext: true }));
    body.push(para(decl.text || '', { keepNext: true }));
    body.push(para('שם המאשר: ______________________     תפקיד: ______________________', { spacing: { before: 200 }, keepNext: true }));
    body.push(para('נא להקיף בעיגול:   ' + (decl.roles || []).join('   /   '), { spacing: { before: 120 }, keepNext: true }));
    body.push(para('חתימה: ______________________     תאריך: ______________', { spacing: { before: 200 }, keepNext: true }));
    const signCells = [cell(para(`עורך המבדק: ${cons.name || ''}${cons.license ? ' מ.ר ' + cons.license : ''}`, { spacing: { before: 200 } }), half, { borders: noBorders })];
    signCells.push(cell(cons.stamp ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [img(cons.stamp, 160, 110)] })] : [para('חותמת וחתימה: ______________', { spacing: { before: 200 } })], USABLE - half, { borders: noBorders }));
    body.push(table([new TableRow({ children: signCells })], [half, USABLE - half], { borders: noBorders }));

    // ---------- דף תמונות ----------
    if (photoIndex.length) {
      body.push(new Paragraph({ children: [new PageBreak()] }));
      body.push(para('תמונות', { alignment: AlignmentType.CENTER, runOpts: { bold: true, size: 28, underline: {} }, spacing: { after: 120 } }));
      const perRow = photoIndex.length > 12 ? 4 : 3;
      const cw = Math.floor(USABLE / perRow);
      const maxPx = perRow === 4 ? 150 : 200; // גודל תמונה בפיקסלים (נקודות)
      // קיבוץ לפי קדימות, כותרת לכל קדימות
      const groupsSeen = [];
      photoIndex.forEach(e => { if (!groupsSeen.includes(e.group)) groupsSeen.push(e.group); });
      groupsSeen.forEach(g => {
        const items = photoIndex.filter(e => e.group === g);
        if (groupsSeen.length > 1) body.push(para(g.title, { runOpts: { bold: true, size: 22 }, spacing: { before: 120, after: 60 }, keepNext: true }));
        const rows = [];
        for (let i = 0; i < items.length; i += perRow) {
          const slice = items.slice(i, i + perRow);
          const cells = slice.map(e => cell([
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [img(e.photo, maxPx, maxPx)] }),
            para(`${g.shortLabel ? g.shortLabel + ' – ' : ''}ממצא ${e.serial}`, { alignment: AlignmentType.CENTER, runOpts: { bold: true, size: 20 }, spacing: { after: 0 } })
          ], cw, { borders: noBorders, verticalAlign: VerticalAlign.BOTTOM }));
          while (cells.length < perRow) cells.push(cell([empty()], cw, { borders: noBorders }));
          rows.push(new TableRow({ cantSplit: true, children: cells }));
        }
        body.push(table(rows, Array(perRow).fill(cw), { borders: noBorders }));
      });
    }

    return new Document({
      creator: cons.name || '', title: `מבדק בטיחות – ${inst.name || ''}`,
      styles: { default: { document: { run: { font: FONT, size: 22, rightToLeft: true }, paragraph: { bidirectional: true } } } },
      sections: [{
        properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: 1900, bottom: 900, left: MARGIN, right: MARGIN, header: 400, footer: 300 } }, rtlGutter: true },
        headers: { default: header }, footers: { default: footer }, children: body
      }]
    });
  }

  return build;
});
