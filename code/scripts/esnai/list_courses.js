// 抓取 study.do 全部课程清单（结构化 JSON 落盘）
const fs = require('fs');
const path = require('path');
const { connectDailyChrome, findPage, safeDisconnect } = require('../cdp/connect_browser');

const REPO_ROOT = path.resolve(__dirname, '../../../');
const WORKSPACE = process.env.ESNAI_WORKSPACE || path.join(REPO_ROOT, 'data', '_workspace', 'esnai');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await findPage(browser, 'esnai.net');
  const rows = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('table tr').forEach(tr => {
      const cells = [...tr.querySelectorAll('td')].map(c => (c.innerText || '').replace(/\s+/g, ' ').trim());
      const link = tr.querySelector('a.goToStudy') || tr.querySelector('a[href*=studyView]');
      if (cells.length >= 3 && link) {
        const m = (link.getAttribute('href') || '').match(/courseWareId=(\d+)&orderItemId=(\d+)/);
        out.push({
          category: cells[0] || '',
          title: cells[1] || '',
          teacher: (cells[1].match(/[^\s]+(?=\s*\d\.\d学时)/) || [''])[0],
          hours: (cells[1].match(/[\d.]+学时/) || [''])[0],
          progress: cells[2] || '',
          courseWareId: m ? m[1] : '',
          orderItemId: m ? m[2] : '',
        });
      }
    });
    return out;
  });
  fs.writeFileSync(path.join(WORKSPACE, 'courses.json'), JSON.stringify(rows, null, 2));
  rows.forEach((r, i) => console.log(`${i + 1}. ${r.title} | ${r.teacher} | ${r.hours} | ${r.progress} | ${r.courseWareId}`));
  console.log('\n共 ' + rows.length + ' 门');
  await safeDisconnect(browser);
})().catch(e => { console.error('ERR', e); process.exit(1); });
