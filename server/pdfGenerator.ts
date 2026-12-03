import PDFDocument from 'pdfkit';
import type {
  AgConfig,
  AgResolution,
  AppelDeFonds,
  BuildingInfo,
  Lot,
  PaymentEntry,
} from '../src/types/darkoum';

function renderPdfBuffer(buildFn: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 46 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    buildFn(doc);
    doc.end();
  });
}

function drawHeader(doc: PDFKit.PDFDocument, building: BuildingInfo, title: string, refCode: string) {
  doc.rect(0, 0, doc.page.width, 82).fill('#0C151C');
  doc.fillColor('#5EEAD4').fontSize(10).text('DARKOUM · SYNDICAT DE COPROPRIETE (MAROC)', 46, 22);
  doc.fillColor('#FFFFFF').fontSize(18).text(title, 46, 38);
  doc.fillColor('#CBD5E1').fontSize(9).text(`${building.name} · ${building.address}, ${building.city}`, 46, 62);
  doc.fillColor('#94A3B8').fontSize(9).text(`Ref: ${refCode}`, 46, 22, { align: 'right', width: doc.page.width - 92 });
  doc.moveDown(3);
  doc.fillColor('#0F172A');
}

export async function generateReceiptPdf(params: {
  building: BuildingInfo;
  payment: PaymentEntry;
  lot?: Lot;
}): Promise<Buffer> {
  const { building, payment, lot } = params;
  return renderPdfBuffer((doc) => {
    drawHeader(doc, building, "QUITTANCE / RECU D'ENCAISSEMENT", payment.receiptNumber);

    const startY = 110;
    doc.fontSize(11).fillColor('#475569').text("Copropriete :", 46, startY);
    doc.fontSize(11).fillColor('#0F172A').text(`${building.name} (${building.city})`, 190, startY);

    const rows: Array<[string, string]> = [
      ['Numero de recu', payment.receiptNumber],
      ['Date d\'operation', payment.date],
      ['Lot concerne', lot ? `Lot ${lot.numero} (${lot.etage})` : payment.lotId],
      ['Coproprietaire / Payeur', lot?.ownerName || payment.recordedBy],
      ['Mode de reglement', payment.method],
      ['Statut', payment.status === 'valide' ? 'Valide et credite' : payment.status],
      ['Reference / Motif', payment.referenceNote],
      ['Saisi / Rapproche par', payment.reconciledBy || payment.recordedBy],
    ];

    let y = startY + 26;
    for (const [k, v] of rows) {
      doc.moveTo(46, y - 6).lineTo(doc.page.width - 46, y - 6).strokeColor('#E2E8F0').stroke();
      doc.fontSize(10).fillColor('#64748B').text(k, 46, y);
      doc.fontSize(10).fillColor('#0F172A').text(v, 190, y, { width: 350 });
      y += 26;
    }

    y += 14;
    doc.roundedRect(46, y, doc.page.width - 92, 64, 6).fill('#F0FDFA').stroke('#0F766E');
    doc.fillColor('#0F766E').fontSize(10).text('MONTANT CREDITE AU COMPTE DU LOT', 62, y + 12);
    doc.fillColor('#0C151C').fontSize(20).text(`${payment.amountDh.toLocaleString('fr-FR')} DH`, 62, y + 30);

    // Visual Official Syndicat Stamp Seal ("PAYÉ / ACQUITTÉ")
    const isValidated = payment.status === 'valide';
    const stampColor = isValidated ? '#0F766E' : '#B45309';
    const stampX = doc.page.width - 122;
    const stampY = y + 32;
    doc.save();
    doc.translate(stampX, stampY).rotate(-11);
    doc.circle(0, 0, 38).lineWidth(2).strokeColor(stampColor).stroke();
    doc.circle(0, 0, 33).lineWidth(0.75).strokeColor(stampColor).stroke();
    doc.fillColor(stampColor).fontSize(8).text('SYNDICAT CERTIFIE', -34, -14, { width: 68, align: 'center' });
    doc.fontSize(10.5).text(isValidated ? 'PAYE / ACQUITTE' : 'EN ATTENTE', -34, -2, { width: 68, align: 'center' });
    doc.fontSize(7).text(payment.receiptNumber, -34, 12, { width: 68, align: 'center' });
    doc.restore();

    y += 84;
    doc.fontSize(9).fillColor('#475569').text(
      `Cachet numerique & reference d'integrite : ${payment.id.toUpperCase()} · ${payment.cmiTransactionId || payment.receiptNumber}`,
      46,
      y
    );

    doc.fontSize(8.5).fillColor('#64748B').text(
      `Document genere automatiquement par Darkoum le ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Conforme Loi 18-00 / 41.25 & Loi 09-08 CNDP.`,
      46,
      doc.page.height - 70,
      { width: doc.page.width - 92 }
    );
  });
}

export async function generateAppelDeFondsPdf(params: {
  building: BuildingInfo;
  appel: AppelDeFonds;
  lot?: Lot;
}): Promise<Buffer> {
  const { building, appel, lot } = params;
  return renderPdfBuffer((doc) => {
    drawHeader(doc, building, `AVIS D'APPEL DE FONDS · ${appel.quarter} ${appel.year}`, appel.noticeNumber);

    let y = 112;
    const rows: Array<[string, string]> = [
      ['Numero d\'avis', appel.noticeNumber],
      ['Lot', `Lot ${appel.lotNumero} (${lot?.etage || ''})`],
      ['Tantiemes (Gen / Asc / Eau)', lot ? `${lot.tantiemes.general} / ${lot.tantiemes.ascenseur} / ${lot.tantiemes.eau} (sur 1000)` : '-'],
      ['Coproprietaire', lot?.ownerName || 'Coproprietaire du lot'],
      ['Echeance de paiement', appel.dueDate],
      ['Montant appele (trimestre)', `${appel.amountDh.toLocaleString('fr-FR')} DH`],
      ['Deja regle sur cet avis', `${appel.paidDh.toLocaleString('fr-FR')} DH`],
      ['Reste a payer', `${Math.max(0, appel.amountDh - appel.paidDh).toLocaleString('fr-FR')} DH`],
    ];

    for (const [k, v] of rows) {
      doc.moveTo(46, y - 6).lineTo(doc.page.width - 46, y - 6).strokeColor('#E2E8F0').stroke();
      doc.fontSize(10).fillColor('#64748B').text(k, 46, y);
      doc.fontSize(10).fillColor('#0F172A').text(v, 220, y, { width: 320 });
      y += 26;
    }

    y += 18;
    doc.fontSize(10).fillColor('#0F172A').text('Modalites de reglement :', 46, y);
    doc.fontSize(9.5).fillColor('#475569').text(
      '- Paiement en ligne CMI depuis votre espace Darkoum (recu immediat).\n- Virement bancaire sur le compte du syndicat avec la reference : ' +
        appel.noticeNumber +
        '\n- Cheque ou especes contre quittance aupres du syndic.',
      46,
      y + 18,
      { width: doc.page.width - 92 }
    );
  });
}

export async function generateAgDossierPdf(params: {
  building: BuildingInfo;
  agConfig: AgConfig;
  resolutions: AgResolution[];
}): Promise<Buffer> {
  const { building, agConfig, resolutions } = params;
  return renderPdfBuffer((doc) => {
    drawHeader(doc, building, 'DOSSIER PREPARATOIRE ASSEMBLEE GENERALE', `AG-${agConfig.nextAgDate}`);

    doc.fontSize(10).fillColor('#0F766E').text(agConfig.lawFramework, 46, 104);
    doc.fontSize(9.5).fillColor('#334155').text(agConfig.juristNotice, 46, 120, { width: doc.page.width - 92 });

    let y = 160;
    doc.fontSize(10).fillColor('#0F172A').text(
      `Date AG : ${agConfig.nextAgDate}  |  Quorum 1er appel : ${agConfig.quorumFirstCallPct}%  |  2e appel : ${agConfig.quorumSecondCallPct}%  |  Fonds travaux : ${agConfig.worksFundRatePct}%`,
      46,
      y
    );
    y += 26;

    for (const r of resolutions) {
      if (y > doc.page.height - 130) {
        doc.addPage();
        y = 50;
      }
      const pourT = r.intents.filter((i) => i.choice === 'pour').reduce((s, i) => s + i.tantiemesGeneral, 0);
      const contreT = r.intents.filter((i) => i.choice === 'contre').reduce((s, i) => s + i.tantiemesGeneral, 0);

      doc.roundedRect(46, y, doc.page.width - 92, 68, 4).stroke('#CBD5E1');
      doc.fontSize(11).fillColor('#0F172A').text(`${r.order}. ${r.title}`, 58, y + 10, { width: doc.page.width - 120 });
      doc.fontSize(9).fillColor('#475569').text(r.description, 58, y + 26, { width: doc.page.width - 120 });
      doc.fontSize(8.5).fillColor('#0F766E').text(
        `Majorite : ${r.requiredMajority}  |  Cle : ${r.repartitionKey}${r.estimatedBudgetDh ? `  |  Budget : ${r.estimatedBudgetDh.toLocaleString('fr-FR')} DH` : ''}  |  Intentions Pour: ${pourT}/1000, Contre: ${contreT}/1000`,
        58,
        y + 48
      );
      y += 80;
    }
  });
}

export async function generateAgAttendancePdf(params: {
  building: BuildingInfo;
  agConfig: AgConfig;
  lots: Lot[];
}): Promise<Buffer> {
  const { building, agConfig, lots } = params;
  return renderPdfBuffer((doc) => {
    drawHeader(doc, building, 'FEUILLE DE PRESENCE & MANDATS AG', `PRES-${agConfig.nextAgDate}`);

    let y = 108;
    doc.fontSize(9.5).fillColor('#334155').text(
      `Date AG : ${agConfig.nextAgDate} · Total tantiemes generaux : ${building.totalTantiemesGeneral} · Procurations notariees/adoul : ${agConfig.requireNotarialProxy ? 'Exigees (Loi 41.25)' : 'Standard'}`,
      46,
      y
    );
    y += 22;

    // Table header
    doc.rect(46, y, doc.page.width - 92, 22).fill('#0C151C');
    doc.fillColor('#FFFFFF').fontSize(8.5);
    doc.text('Lot', 54, y + 7);
    doc.text('Coproprietaire', 100, y + 7);
    doc.text('Tant. Gen', 265, y + 7);
    doc.text('Mode (Direct / Notaire / Adoul)', 330, y + 7);
    doc.text('Signature', 475, y + 7);
    y += 26;

    for (const lot of lots) {
      if (y > doc.page.height - 65) {
        doc.addPage();
        y = 50;
      }
      doc.moveTo(46, y + 20).lineTo(doc.page.width - 46, y + 20).strokeColor('#E2E8F0').stroke();
      doc.fillColor('#0F172A').fontSize(9);
      doc.text(lot.numero, 54, y + 4);
      doc.text(lot.ownerName.slice(0, 28), 100, y + 4);
      doc.text(`${lot.tantiemes.general}/1000`, 265, y + 4);
      doc.fillColor('#64748B').text('[ ] Direct   [ ] Mandat', 330, y + 4);
      doc.text('________________', 465, y + 4);
      y += 24;
    }
  });
}
