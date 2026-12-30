"""Generate one candidate translation locally with Amazon Bedrock and the existing DynamoDB allowance.

Run only when preparing a language for editorial review. Never point the model at a
user profile. This script cannot publish outputs or write them to the phrase pack.
"""
import argparse
import datetime
import json
import os
import sys
from pathlib import Path

LANGUAGES = {"af":"Afrikaans","sq":"Albanian","am":"Amharic","ar":"Arabic","hy":"Armenian","az":"Azerbaijani","bn":"Bengali","bs":"Bosnian","bg":"Bulgarian","ca":"Catalan","zh":"Chinese (Simplified)","zh-TW":"Chinese (Traditional)","hr":"Croatian","cs":"Czech","da":"Danish","fa-AF":"Dari","nl":"Dutch","en":"English","et":"Estonian","fa":"Farsi (Persian)","tl":"Filipino, Tagalog","fi":"Finnish","fr":"French","fr-CA":"French (Canada)","ka":"Georgian","de":"German","el":"Greek","gu":"Gujarati","ht":"Haitian Creole","ha":"Hausa","he":"Hebrew","hi":"Hindi","hu":"Hungarian","is":"Icelandic","id":"Indonesian","ga":"Irish","it":"Italian","ja":"Japanese","kn":"Kannada","kk":"Kazakh","ko":"Korean","lv":"Latvian","lt":"Lithuanian","mk":"Macedonian","ms":"Malay","ml":"Malayalam","mt":"Maltese","mr":"Marathi","mn":"Mongolian","no":"Norwegian (Bokmål)","ps":"Pashto","pl":"Polish","pt":"Portuguese (Brazil)","pt-PT":"Portuguese (Portugal)","pa":"Punjabi","ro":"Romanian","ru":"Russian","sr":"Serbian","si":"Sinhala","sk":"Slovak","sl":"Slovenian","so":"Somali","es":"Spanish","es-MX":"Spanish (Mexico)","sw":"Swahili","sv":"Swedish","ta":"Tamil","te":"Telugu","th":"Thai","tr":"Turkish","uk":"Ukrainian","ur":"Urdu","uz":"Uzbek","vi":"Vietnamese","cy":"Welsh"}
PHRASES = ["Food allergy card","I must avoid these ingredients.","Please ask the kitchen","Does this dish, including sauces and garnishes, contain any of these ingredients?","Are utensils, cooking equipment or preparation surfaces shared with these allergens?","Thank you for checking.","No allergens selected","Add the ingredients you need to avoid before sharing this card.","Name","Original wording","Machine translation. Please verify with a fluent speaker before use.","Milk","Egg","Peanut","Tree nuts","Crustacean shellfish","Fish","Wheat","Soy","Sesame","Mollusks","Mustard","Celery","Lupin beans","Grains containing gluten","Sulfites"]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("locale",choices=sorted(set(LANGUAGES)-{"en"}))
    parser.add_argument("--request-draft",action="store_true",help="Reserve two usage units and request one Nova draft.")
    args=parser.parse_args()
    if not args.request_draft:
        print("Dry run. No AWS calls. Target",args.locale)
        return
    import boto3
    from botocore.config import Config
    region="us-east-2"
    table=os.environ["BUDGET_TABLE"]
    opts=Config(retries={"total_max_attempts":1})
    client=boto3.client("bedrock-runtime",region_name=region,config=opts)
    prompt=("Translate this JSON list of food allergy card strings into "+LANGUAGES[args.locale]+
        " ("+args.locale+"). Preserve the order of all 26 strings and distinctions between each ingredient. "
        "Do not combine peanuts and tree nuts, or crustaceans and mollusks. Return only a JSON array.\n"+json.dumps(PHRASES))
    # Use exactly the deployed backend's limit and monthly spend reservation,
    # not a separate hardcoded allowance. Preserve the existing-row requirement.
    sys.path.insert(0,str(Path(__file__).parents[1]/"backend"))
    import nova_handler as quota
    day=datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    lifetime=quota.counter_update("lifetime",quota.GLOBAL_LIMIT,2)
    lifetime["Update"]["ConditionExpression"]="attribute_exists(#n) AND #n < :max"
    quota.transact(boto3.client("dynamodb",region_name=region,config=opts),
        [lifetime,quota.spend_update(day,2*quota.UNIT_COST_MICRO_USD)])
    result=client.converse(modelId="us.amazon.nova-2-lite-v1:0",
        messages=[{"role":"user","content":[{"text":prompt}]}],
        inferenceConfig={"maxTokens":1200,"temperature":0})
    if result["stopReason"]!="end_turn":
        raise ValueError("Incomplete response")
    candidate=json.loads(result["output"]["message"]["content"][0]["text"].strip().removeprefix("```json").removesuffix("```").strip())
    if not isinstance(candidate,list) or len(candidate)!=len(PHRASES) or not all(isinstance(x,str) and x.strip() and len(x)<500 for x in candidate) or len(set(candidate[11:]))!=15:
        raise ValueError("Rejected invalid draft")
    print(json.dumps({"status":"Unverified draft for fluent-speaker review","code":args.locale,
        "pairs":list(zip(PHRASES,candidate))},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
