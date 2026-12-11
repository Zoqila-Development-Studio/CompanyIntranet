const express = require('express');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const s = require('./service');
const router=express.Router();
const escapeICS = value=>String(value||'').replace(/\\/g,'\\\\').replace(/[\r\n]+/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
const stamp=iso=>iso.replace(/[-:]/g,'').replace(/\.\d{3}/,'');
function ical(rows) {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CompanyIntranet//Boardroom//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
  for(const row of rows)lines.push('BEGIN:VEVENT',`UID:${row.id}@company-intranet`,`DTSTAMP:${stamp(new Date().toISOString())}`,`DTSTART:${stamp(row.start)}`,`DTEND:${stamp(row.end)}`,`SUMMARY:${escapeICS(row.title)}`,`LOCATION:${escapeICS(row.room_name)}`,`DESCRIPTION:${escapeICS(row.notes)}`,`CLASS:${row.private?'PRIVATE':'PUBLIC'}`,`STATUS:${row.status==='cancelled'?'CANCELLED':row.status==='pending'?'TENTATIVE':'CONFIRMED'}`,`SEQUENCE:${row.revision}`,'END:VEVENT');
  lines.push('END:VCALENDAR');return lines.map(line=>line.match(/.{1,70}/gu)?.join('\r\n ')||'').join('\r\n')+'\r\n';
}
const columns=['room_name','area_name','start','end','title','type','status','owner_id','notes'];
const csvCell=value=>'"'+String(value??'').replace(/^[=+@\-\t\r]/,"'\u0024&").replace(/"/g,'""')+'"';
router.get('/reports',async(req,res,next)=>{
  try {
    const rows=await s.transaction(conn=>s.listBookings(conn,req.user,req.query));
    const summary={};for(const row of rows){if(['cancelled','rejected'].includes(row.status))continue;const key=row.room_name;summary[key]??={count:0,minutes:0};summary[key].count++;summary[key].minutes+=(Date.parse(row.end)-Date.parse(row.start))/60000;}
    const format=req.query.format||'json';
    if(format==='json')return res.json({success:true,data:{rows,summary}});
    res.set('Content-Disposition',`attachment; filename="boardroom-report.${format==='ical'?'ics':format}"`);
    if(format==='ical')return res.type('text/calendar').send(ical(rows));
    if(format==='csv')return res.type('text/csv').send('\uFEFF'+[columns.map(csvCell).join(','),...rows.map(row=>columns.map(k=>csvCell(row[k])).join(','))].join('\r\n'));
    if(format==='xlsx') {
      const workbook=new ExcelJS.Workbook();const sheet=workbook.addWorksheet('Bookings');sheet.columns=columns.map(k=>({header:k,key:k,width:k==='title'?40:25}));for(const row of rows)sheet.addRow(Object.fromEntries(columns.map(k=>[k,String(row[k]??'')])));sheet.autoFilter='A1:I1';sheet.views=[{state:'frozen',ySplit:1}];
      res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');await workbook.xlsx.write(res);return res.end();
    }
    if(format==='pdf') {
      res.type('application/pdf');const doc=new PDFDocument({margin:40,size:'A4'});doc.pipe(res);doc.fontSize(20).text('Boardroom booking report');
      for(const row of rows){doc.moveDown().fontSize(12).text(`${row.room_name} | ${row.title}`).fontSize(10).text(`${row.start} – ${row.end} (UTC)`).text(`Status: ${row.status}`);if(row.notes)doc.text(row.notes);}
      doc.end();return;
    }
    if(format==='html') {
      const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      return res.type('text/html').send('<!doctype html><html lang="en"><meta charset="utf-8"><title>Boardroom report</title><h1>Boardroom booking report</h1><table><thead><tr>'+columns.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+columns.map(k=>'<td>'+esc(row[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></html>');
    }
    throw new s.BookingError(400,'Unsupported report format');
  } catch(e){next(e);}
});
module.exports=router;
module.exports.ical=ical;
