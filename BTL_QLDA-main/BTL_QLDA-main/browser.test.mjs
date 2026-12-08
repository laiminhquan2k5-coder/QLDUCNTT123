import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { start } from './test-server.mjs';

test('Chromium: three role dashboards, mobile navigation and draft persistence', {timeout:90000}, async t=>{
  const {origin}=await start(t,'1');
  // PW_CHANNEL=msedge or chrome reuses an installed browser when Playwright's own Chromium is not downloaded.
  const browser=await chromium.launch(process.env.PW_CHANNEL?{channel:process.env.PW_CHANNEL}:{});
  t.after(()=>browser.close());
  const roles=[['customer01','Tổng quan'],['appraisal01','Tổng quan'],['admin01','Tổng quan quản trị']];
  for(const [account,heading] of roles){
    const mobile=account==='customer01';
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:900}});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',res=>{if(/\.(css|js|svg)$/.test(new URL(res.url()).pathname)&&res.status()>=400)errors.push(`${res.status()}: ${res.url()}`);});
    await page.goto(origin);
    await page.locator(`[data-demo="${account}"]`).click();
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await page.getByRole('heading',{name:heading,exact:true}).waitFor();
    if(mobile){
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
      await page.getByRole('button',{name:'Mở hoặc thu gọn menu'}).click();
      await page.getByRole('navigation').getByRole('link',{name:'Tạo hồ sơ vay'}).click();
      await page.locator('input[value="HOUSE_DEVELOPER"]').check();
      await page.getByRole('button',{name:'Tạo bản nháp'}).click();
      const record=page.getByRole('heading',{name:/^HLC-\d{6}-\d+$/});
      await record.waitFor();
      const code=await record.textContent();
      await page.reload();
      await page.getByRole('heading',{name:code,exact:true}).waitFor();
    }
    if(account==='appraisal01'){
      const list=await page.evaluate(async()=>(await (await fetch('/api/applications')).json()).applications);
      await page.goto(`${origin}/#/applications/${list.find(a=>a.status==='COMPLETED').id}/report`);
      await page.getByRole('heading',{name:'Hướng dẫn bước tiếp theo'}).waitFor();
      await page.getByText('Giấy tờ cần mang bản gốc').waitFor();
      const target=list.find(a=>a.status==='UNDER_REVIEW');
      await page.goto(`${origin}/#/applications/${target.id}/review`);
      const form=page.locator('#review-form');
      await form.waitFor();
      for(const group of await form.locator('.segmented').all())await group.locator('input[value=PASSED]').check({force:true});
      await form.locator('input[name=appraisedValue]').fill('3000000000');
      assert.match(await form.locator('#appraised-ltv').textContent(),/%/);
      await form.locator('select[name=outcome]').selectOption('ELIGIBLE');
      await form.locator('textarea[name=note]').fill('Hồ sơ đầy đủ.');
      await form.getByRole('button',{name:'Lưu đánh giá'}).click();
      await page.getByRole('button',{name:'Xác nhận kết quả'}).waitFor();
    }
    if(account==='admin01')for(const [path,title] of [['permissions','Phân quyền'],['loan-types','Loại hồ sơ'],['checklist','Checklist giấy tờ'],['criteria','Bộ tiêu chí']]){
      await page.goto(`${origin}/#/${path}`);
      await page.getByRole('heading',{name:title,exact:true}).waitFor();
    }
    if(account==='admin01'){
      await page.goto(`${origin}/#/permissions`);
      await page.locator('input[name=USER_MANAGE][value=APPRAISER]').check();
      page.once('dialog',dialog=>dialog.accept());
      await page.getByRole('button',{name:'Lưu phân quyền'}).click();
      await page.locator('#toast',{hasText:'Đã lưu phân quyền.'}).waitFor();
      assert.ok(await page.locator('input[name=USER_MANAGE][value=APPRAISER]').isChecked());
      await page.goto(`${origin}/#/users`);
      await page.locator('tr',{hasText:'appraisal02'}).getByRole('button',{name:'Quyền'}).click();
      await page.locator('#access-dialog input[value=AUDIT_VIEW]').check();
      await page.locator('#access-dialog').getByRole('button',{name:'Lưu'}).click();
      await page.locator('#toast',{hasText:'Đã lưu quyền của tài khoản.'}).waitFor();
      await page.locator('tr',{hasText:'appraisal02'}).locator('.chip',{hasText:'Quyền riêng'}).waitFor();
      await page.goto(`${origin}/#/audit`);
      await page.locator('select[name=account]').selectOption({label:'Quản trị hệ thống (admin01)'});
      await page.getByRole('heading',{name:'Hoạt động của Quản trị hệ thống'}).waitFor();
      await page.locator('td',{hasText:'Phân quyền riêng cho tài khoản'}).first().waitFor();
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
