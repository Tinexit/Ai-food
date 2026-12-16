"""Rebuild the public subset from USDA SR Legacy CSV 2018-04 and the existing research table."""
import ast
import csv
import io
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
archive = zipfile.ZipFile(sys.argv[1])


def table(name):
    path = next(n for n in archive.namelist() if n.endswith('/' + name + '.csv'))
    return csv.DictReader(io.TextIOWrapper(archive.open(path), encoding='utf8'))


keys = dict(zip("1008 1003 1005 1004 1079 2000 1258 1257 1292 1293 1087 1089 1090 1092 1093 1095 1106 1178 1162 1114 1177 1109 1185".split(),
                "kcal protein carbs fat fibre sugar saturated trans mono poly calcium iron magnesium potassium sodium zinc a b12 c d folate e k".split(),strict=True))
ids = dict(zip("""169757 171844 172421 173424 170457 171284 171688 173944 169097 169910 170393 168409
168462 170026 170427 173044 169134 167762 168393 169260 173757 175194 174076 171845 168893 174288 173412 171413 171025 173468 169655 172217 171890 173227 171477 170000 169230 169231 169997 172231 169716 168871 169228 169975 169986 170379 170420 170567 170169 167746 167765 169124 169926 171705 174683""".split(),
"""Cooked rice|Roti|Lentils (boiled)|Boiled egg|Tomato|Plain curd|Apple|Banana|Orange|Mango|Carrot|Cucumber|Spinach|Potato|Green capsicum|Guava|Pomegranate|Strawberry|Bitter gourd|Okra|Chickpeas (boiled)|Rajma (boiled)|Paratha|Naan|Atta|Besan|Butter oil|Olive oil|Sunflower oil|Salt|Sugar|Whole milk|Black coffee|Black tea|Chicken breast|Onion|Garlic|Ginger|Coriander|Turmeric|Jowar grain|Millet (cooked)|Brinjal|Cabbage|Cauliflower|Broccoli|Green peas|Almonds|Coconut|Lemon|Watermelon|Pineapple|Papaya|Avocado|Grapes""".split('|'),strict=True))
ids.update(dict(zip('167763 168933 168943 169714 169761 170919 170923 170924 170931 172420 172430 173410 173454 174924 173647 174259'.split(), 'Tamarind|Semolina|Sorghum flour|Rice flour|Wheat flour|Cardamom|Cumin seeds|Curry powder|Black pepper|Raw lentils|Peanuts|Salted butter|Milk powder|White bread|Water|Urad dal'.split('|'),strict=True)))
aliases = {'Cooked rice':'rice|chawal|चावल|ಅನ್ನ','Roti':'chapati|chapathi|rotti|रोटी|ಚಪಾತಿ','Boiled egg':'egg|anda|अंडा|ಮೊಟ್ಟೆ','Plain curd':'curd|yogurt|dahi|दही|ಮೊಸರು','Okra':'bhindi','Spinach':'palak','Chickpeas (boiled)':'chana','Atta':'wheat flour','Butter oil':'ghee','Tomato':'ಟೊಮೇಟೊ|टमाटर','Apple':'सेब|ಸೇಬು','Banana':'केला|ಬಾಳೆಹಣ್ಣು','Orange':'संतरा|ಕಿತ್ತಳೆ','Potato':'aloo','Green capsicum':'capsicum','Bitter gourd':'karela'}
desc = {row['fdc_id']:row['description'] for row in table('food') if row['fdc_id'] in ids}
rows = {id_:dict(name=name,source='USDA SR Legacy',ref=id_,note=desc[id_],aliases=aliases[name].split('|') if name in aliases else [],per100={}) for id_,name in ids.items()}
for row in table('food_nutrient'):
    if row['fdc_id'] in rows and row['nutrient_id'] in keys and row['amount']:
        rows[row['fdc_id']]['per100'][keys[row['nutrient_id']]]=float(row['amount'])
foods = list(rows.values())
tree = ast.parse((ROOT/'backend/nutrition.py').read_text('utf8'))
legacy = ast.literal_eval(next(x.value for x in tree.body if isinstance(x,ast.AnnAssign) and x.target.id=='FOODS'))
for k in ('idli','dosa','samosa','paneer','dal','vegetable','bread','jujube'):
    r=legacy[k]
    foods.append(dict(name=r['en'],aliases=[k,r['hi']],ref=k,source='Project estimate',note='IFCT-style project subset. Recipe dependent, no original row citation.',
                      per100={key:r[raw] for key,raw in zip('kcal protein carbs fat fibre sugar sodium saturated'.split(),'calories_kcal protein_g carbohydrates_g fat_g fiber_g sugar_g sodium_mg saturated_fat_g'.split(),strict=True)}))
for food in foods:
    food['category']='Ingredient' if food['source'].startswith('USDA') else 'Regional food'
    food['grams']=100
(ROOT/'frontend/src/lib/foods.json').write_text(json.dumps(foods,ensure_ascii=False,indent=2)+'\n','utf8')
sql = """begin;
insert into model_versions(name,evaluation) values ('stage1_seg.onnx','{"rasoi_mask_map50":0.3059}'),('stage2_freshness.onnx','{"validation_crops":820,"accuracy":0.9634}') on conflict do nothing;
insert into nutrition_sources(name,url,license) values
('USDA SR Legacy','https://fdc.nal.usda.gov/download-datasets/','USDA public domain, April 2018'),
('Project estimate','https://github.com/Tinexit/Ai-food/blob/main/backend/nutrition.py','Research estimates, verify before distribution') on conflict do nothing;
do $seed$
declare row_data jsonb; fid uuid;
begin
for row_data in select value from jsonb_array_elements($data$""" + json.dumps(foods,ensure_ascii=False,separators=(',',':')) + """$data$) loop
insert into food_catalog(name,category,source_id,external_id)
select row_data->>'name',row_data->>'category',id,row_data->>'ref' from nutrition_sources where name=row_data->>'source'
on conflict(source_id,external_id) do update set name=excluded.name returning id into fid;
insert into food_aliases(food_id,alias) select fid,value from jsonb_array_elements_text(row_data->'aliases') on conflict do nothing;
insert into food_nutrients(food_id,nutrient,amount_per_100g,unit)
select fid,key,value::numeric,case when key='kcal' then 'kcal' when key in ('a','b12','d','folate','k') then 'µg'
when key in ('iron','sodium','calcium','potassium','magnesium','zinc','c','e') then 'mg' else 'g' end from jsonb_each_text(row_data->'per100')
on conflict(food_id,nutrient) do update set amount_per_100g=excluded.amount_per_100g;
end loop;
end $seed$;
commit;
"""
(ROOT/'supabase/seed.sql').write_text(sql,'utf8')
print(len(foods),foods[0])
