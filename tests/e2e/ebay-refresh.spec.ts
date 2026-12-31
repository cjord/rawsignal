import {test,expect} from "@playwright/test";

test("a known daily limit avoids an ineffective refresh while preserving marketplace links",async({page})=>{
 const methods:string[]=[];
 await page.route("**/api/ebay/listings?productId=*",route=>{
  methods.push(route.request().method());
  return route.fulfill({json:{snapshot:null,canRefresh:true,quotaReset:Date.now()+60000}});
 });
 await page.goto("/cards/497606?e2e=known-quota");
 const panel=page.locator(".detail-ebay");
 await panel.scrollIntoViewIfNeeded();
 await expect(panel).toContainText("Resets at midnight UTC");
 await expect(panel.getByRole("button",{name:"Load eBay Listings"})).toHaveCount(0);
 await expect(panel.getByRole("link",{name:/Browse eBay/})).toBeVisible();
 expect(methods).toEqual(["GET"]);
});

for(const path of ["/cards/497606","/sealed/476451?market=pokemon"]){
 test("eBay requires an explicit refresh and respects the daily limit on "+path,async({page})=>{
  const methods:string[]=[];
  await page.route("**/api/ebay/listings?productId=*",async route=>{
   const request=route.request();
   methods.push(request.method());
   if(request.method()==="GET")return route.fulfill({json:{snapshot:null,canRefresh:true}});
   expect(request.headers()["x-listing-refresh"]).toBe("1");
   return route.fulfill({status:429,headers:{"Retry-After":"3600"},json:{status:"quota"}});
  });
  const url=new URL(path,"http://localhost");
  url.searchParams.set("e2e","ebay-explicit-refresh");
  await page.goto(url.pathname+url.search);
  const panel=page.locator(".detail-ebay");
  await panel.scrollIntoViewIfNeeded();
  const button=panel.getByRole("button",{name:"Load eBay Listings"});
  await expect(button).toBeVisible();
  expect(methods).toEqual(["GET"]);
  await button.click();
  await expect(panel).toContainText("Resets at midnight UTC");
  await expect(button).toHaveCount(0);
  expect(methods).toEqual(["GET","POST"]);
  await expect(panel.getByRole("link",{name:/Sold listings/})).toBeVisible();
 });
}
