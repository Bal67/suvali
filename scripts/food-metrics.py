#!/usr/bin/env python3
"""Read-only aggregate metrics. No food names, account IDs, or images returned.

Use only a role with GetItem on food:v1:metrics and food:v1:metrics:*.
Optional --input accepts a JSON array of exported typed DynamoDB metric items;
no AWS credentials are needed in offline mode.
"""
import argparse,datetime,json,os
METRICS=("reviews","predicted","agreed","removed","added","changed")

def summarize(item):
    values={k:int(item.get(k,{"N":"0"})["N"]) for k in METRICS}
    values["labelAgreementRate"]=round(values["agreed"]/values["predicted"],4) if values["predicted"] else None
    values["reviewChangeRate"]=round(values["changed"]/values["reviews"],4) if values["reviews"] else None
    return values

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--input");p.add_argument("--table",default=os.environ.get("BUDGET_TABLE","SuvaliNovaPreviewUsage"))
    p.add_argument("--region",default="us-east-2");p.add_argument("--days",type=int,default=7,choices=range(1,31))
    a=p.parse_args()
    today=datetime.datetime.now(datetime.timezone.utc).date()
    keys=["food:v1:metrics"]+["food:v1:metrics:"+str(today-datetime.timedelta(days=i)) for i in reversed(range(a.days))]
    if a.input:
        with open(a.input) as f:items={v["pk"]["S"]:v for v in json.load(f)}
    else:
        import boto3
        from botocore.config import Config
        db=boto3.client("dynamodb",region_name=a.region,config=Config(retries={"total_max_attempts":1}))
        items={k:db.get_item(TableName=a.table,Key={"pk":{"S":k}},ConsistentRead=True).get("Item",{}) for k in keys}
    print(json.dumps({"definition":"Opt-in user label agreement, not clinical or measured model accuracy.","lifetime":summarize(items.get(keys[0],{})),
      "daily":[{"date":k.rsplit(":",1)[1],**summarize(items.get(k,{}))} for k in keys[1:]]},indent=2))
if __name__=="__main__":main()
