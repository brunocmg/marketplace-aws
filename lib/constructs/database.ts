import * as cdk from "aws-cdk-lib/core";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { Construct } from "constructs";

// Fixed, low capacity: the always free tier covers 25 RCU / 25 WCU summed over
// the table AND its indexes. Table 5/5 + category index 5/5 + status index 5/5
// = 15/15.
const CAPACITY = { readCapacity: 5, writeCapacity: 5 };

export class Database extends Construct {
  public readonly table: dynamodb.Table;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    // Single table: every entity lives here, told apart by the key format.
    //   PK=SELLER#<sub>  SK=PRODUCT#<productId>  a seller's product
    //   PK=USER#<sub>    SK=CART#<productId>     an item in a user's cart
    //   PK=USER#<sub>    SK=ORDER#<orderId>      a user's order
    // New entities need no table change: only PK and SK are fixed.
    this.table = new dynamodb.Table(this, "Table", {
      tableName: "Marketplace",
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING }, // the "drawer"
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING }, // the "folder" inside it, kept in order
      billingMode: dynamodb.BillingMode.PROVISIONED, // the mode the always free tier covers (no auto scaling)
      ...CAPACITY,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // lets `cdk destroy` delete it (learning project only!)
    });

    // Second way to search: products by category.
    // Only items that have a `category` attribute show up here (products).
    this.table.addGlobalSecondaryIndex({
      indexName: "CategoryIndex",
      partitionKey: { name: "category", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      ...CAPACITY, // an index has its own capacity, which counts toward the 25/25
    });

    // Third way to search: orders by status (PENDING, APPROVED), oldest first.
    // Only items that have a `status` attribute show up here (orders).
    // `createdAt` is an ISO 8601 date, so sorting it as text sorts it by time.
    this.table.addGlobalSecondaryIndex({
      indexName: "StatusIndex",
      partitionKey: { name: "status", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "createdAt", type: dynamodb.AttributeType.STRING },
      ...CAPACITY,
    });
  }
}
