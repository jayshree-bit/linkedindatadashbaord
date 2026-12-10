import mongoose from 'mongoose';
import EmailPromotionRecord from '../models/EmailPromotionRecord.js';

const removeLegacyEmailPromotionEmailUniqueIndex = async () => {
  const collectionName = EmailPromotionRecord.collection.collectionName;
  const collectionExists = await mongoose.connection.db
    .listCollections({ name: collectionName }, { nameOnly: true })
    .hasNext();
  if (!collectionExists) return;

  const collection = mongoose.connection.db.collection(collectionName);
  const indexes = await collection.indexes();
  const legacyIndex = indexes.find((index) => {
    const key = index.key || {};
    return (
      index.unique &&
      Object.keys(key).length === 4 &&
      key.employeeId === 1 &&
      key.month === 1 &&
      key.year === 1 &&
      key.emailAddress === 1
    );
  });
  if (legacyIndex) await collection.dropIndex(legacyIndex.name);
};

export const connectDB = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await removeLegacyEmailPromotionEmailUniqueIndex();
  console.log('MongoDB connected');
};
