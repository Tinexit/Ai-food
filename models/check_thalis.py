"""Local photo QA. Pass --fetch to download Wikimedia Commons sources into ignored data."""
import hashlib
from pathlib import Path
import sys
from urllib.parse import quote
from urllib.request import urlopen, Request
from PIL import Image, ImageOps

FILES = [
    "Indian Vegetarian Thali with Roti and Curries.jpg",
    "Veg indian thali.jpeg",
    "Full Meal (Thali).jpg",
    "The Complete Meal.jpg",
    "Indian vegetarian thali meal on a disposable partitioned plate with roti, rice, dal tadka, aloo gobhi, salad, and pickle in India.jpg",
    "An ideal South Indian Thali.jpg",
    "THALI.JPG",
    "INDIAN FOOD.jpg",
    "Homemade Thali.png",
    "A Tipical Veg North Indian Thali.jpg",
    "Traditional North Indian Thali.jpg",
    "Indian Thali 2024.jpg",
    "North Indian thali.jpg",
    "Indian vegetarian thali meal tray with roti, rice, matar paneer, dal, salad, barfi, and Black Forest pastry in India 01.jpg",
    "Indian Home Made Lunch.jpg",
    "Thali at home.jpg",
    "Wholesome Indian Home-Cooked Thali with Steamed Rice, Roti, Chicken Curry, Dal, and Cauliflower Fry.jpg",
    "An Indian Thaal.jpg",
    "Indian Traditional Thali.JPG",
    "Home-cooked-Indian-food.jpg",
]
root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"backend"))
data = root/"datasets/raw"


def fetch(i):
    path = data/f"thali{i}.jpg"
    if path.exists():
        return
    name = FILES[i].replace(" ","_")
    key = hashlib.md5(name.encode(),usedforsecurity=False).hexdigest()
    url = f"https://upload.wikimedia.org/wikipedia/commons/{key[0]}/{key[:2]}/{quote(name)}"
    req = Request(url,headers={"User-Agent":"NutriLensQA/1.0 (https://github.com/Tinexit/Ai-food)"})
    with urlopen(req,timeout=60) as response:
        im = ImageOps.exif_transpose(Image.open(response))
        im.thumbnail((960,960))
        im.convert("RGB").save(path,quality=92)


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        from concurrent.futures import ThreadPoolExecutor
        data.mkdir(exist_ok=True,parents=True)
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(fetch,range(len(FILES))))
    else:
        from fastapi.testclient import TestClient
        from main import app, analyze
        from inference import PipelineError
        with TestClient(app):
            for i in range(len(FILES)):
                try:
                    response = analyze((data/f"thali{i}.jpg").read_bytes(),"meal",None,"local")
                    print(i, [item["name"] for item in response["items"]]
                          if isinstance(response,dict) else response.status_code, flush=True)
                except PipelineError as error:
                    print(i,error.code)
