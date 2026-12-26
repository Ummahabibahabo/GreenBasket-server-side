
import express from 'express';
import cors from "cors";
import "dotenv/config";
import { MongoClient, ObjectId } from 'mongodb';

const app = express();
const port = process.env.PORT || 5000;

// middleware
app.use(express.json());
app.use(cors());

console.log("Mongo URL exists:", !!process.env.MONGO_DB_URL);

const mongoUrl = process.env.MONGO_DB_URL;

if (!mongoUrl) {
  throw new Error("MONGO_DB_URL is missing!");
}

const client = new MongoClient(mongoUrl);

export async function connectToMongoDB() {
  await client.connect();
  console.log("You successfully connected to MongoDB!");
  return client;
}

const connectedClient = await connectToMongoDB();

const database = connectedClient.db("greenBasketDb");
const usersCollection = database.collection("user");
const productCollection = database.collection("products");

// home route
app.get('/', (req, res) => {
  res.send('Hello World!');
});
// manager
// add product
app.post("/add-product", async (req, res) => {
  const data = req.body;
  const result = await productCollection.insertOne(data);
  res.send(result);
});

// get product
app.get("/products", async (req, res) => {
  const result = await productCollection.find().toArray();
  res.send(result);
});
// email by manager

app.get("/product/:email", async (req, res) => { 
  const { email } = req.params;
  const result = await productCollection.find({ managerEmail: email }).toArray();
  res.send(result)

})
// product -details
app.get("/details-product/:id", async (req, res) => { 
  const { id } = req.params;
  const query = { _id: new ObjectId(id) };
  const result = await productCollection.findOne(query);
  res.send(result)
})
// update data for manager's my store
app.patch("/update-product/:id", async (req, res) => {
  const { id } = req.params;
  const data = req.body;

  delete data._id;

  const query = { _id: new ObjectId(id) };

  const result = await productCollection.updateOne(
    query,
    { $set: data }
  );

  res.send(result);
});
// delete data for manager's my store
app.delete("/delete-product/:id",async(req,res)=>{
  const { id } = req.params;
 
  const query = { _id: new ObjectId(id) };
  const result = await productCollection.deleteOne(query);
  res.send(result)
})
// Local server
app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});

// Export Express app for Vercel
export default app;
